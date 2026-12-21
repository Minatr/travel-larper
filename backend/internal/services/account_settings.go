package services

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// AccountSettingsStore reads and changes the account of the logged-in user.
type AccountSettingsStore interface {
	FindUserByID(ctx context.Context, id uuid.UUID) (models.User, bool, error)
	SetUserLanguage(ctx context.Context, arg models.SetUserLanguageParams) error
	ReplacePassword(ctx context.Context, arg models.ReplacePasswordParams) error
	DeleteOwnAccount(ctx context.Context, id uuid.UUID) (int64, error)
}

// AccountSettingsService changes the settings of one's own account: language, password, and its deletion. A wrong
// password counts as a failed login on the account, so a stolen session cannot be used to guess it.
type AccountSettingsService struct {
	store     AccountSettingsStore
	passwords PasswordVerifier
	hasher    Hasher
	attempts  *LoginAttempts
}

// NewAccountSettingsService creates an AccountSettingsService. attempts is the counter of the logins.
func NewAccountSettingsService(
	store AccountSettingsStore,
	passwords PasswordVerifier,
	hasher Hasher,
	attempts *LoginAttempts,
) *AccountSettingsService {
	return &AccountSettingsService{store: store, passwords: passwords, hasher: hasher, attempts: attempts}
}

// SetLanguage saves the language of the interface chosen by the user, one of those the API accepts.
func (s *AccountSettingsService) SetLanguage(ctx context.Context, userID uuid.UUID, language string) error {
	if err := s.store.SetUserLanguage(ctx, models.SetUserLanguageParams{ID: userID, Language: &language}); err != nil {
		return fmt.Errorf("set language: %w", err)
	}
	return nil
}

// ChangePassword replaces the password once the current one is confirmed, and closes the account's other sessions:
// the session of user stays open.
func (s *AccountSettingsService) ChangePassword(ctx context.Context, user SessionUser, current, next string) error {
	if err := checkPassword(next); err != nil {
		return err
	}
	if err := s.confirmPassword(ctx, user, current); err != nil {
		return fmt.Errorf("change password: %w", err)
	}
	hash, err := s.hasher.Hash(ctx, next)
	if err != nil {
		return fmt.Errorf("change password: %w", err)
	}
	if err := s.store.ReplacePassword(ctx, models.ReplacePasswordParams{
		PasswordHash:  hash,
		UserID:        user.ID,
		KeptSessionID: user.SessionID,
	}); err != nil {
		return fmt.Errorf("change password: %w", err)
	}
	return nil
}

// DeleteAccount deletes the account of user for good once its password is confirmed. Only an active or pending user
// can: a refused or suspended account stays, so that the decision holds, and an admin is deleted on the server
// (make delete-admin).
func (s *AccountSettingsService) DeleteAccount(ctx context.Context, user SessionUser, password string) error {
	if err := checkDeletable(user); err != nil {
		return err
	}
	if err := s.confirmPassword(ctx, user, password); err != nil {
		return fmt.Errorf("delete account: %w", err)
	}
	deleted, err := s.store.DeleteOwnAccount(ctx, user.ID)
	if err != nil {
		return fmt.Errorf("delete account: %w", err)
	}
	if deleted == 0 {
		// An admin changed the status meanwhile.
		return ErrInvalidStatusTransition
	}
	return nil
}

func checkDeletable(user SessionUser) error {
	if user.Role == RoleAdmin {
		return ErrAdminAccountProtected
	}
	switch user.Status {
	case AccountActive, AccountPending:
		return nil
	case AccountRefused:
		return ErrAccountRefused
	case AccountSuspended:
		return ErrAccountSuspended
	default:
		return fmt.Errorf("unknown account status %q", user.Status)
	}
}

// confirmPassword checks password against the account's, under the same per-account limit as the logins.
func (s *AccountSettingsService) confirmPassword(ctx context.Context, user SessionUser, password string) error {
	if s.attempts.Blocked(user.Email) {
		return ErrTooManyLoginFailures
	}
	stored, found, err := s.store.FindUserByID(ctx, user.ID)
	if err != nil {
		return err
	}
	if !found {
		// Deleted since the session was checked.
		return ErrInvalidSession
	}
	matches, err := s.passwords.Verify(ctx, password, stored.PasswordHash)
	if err != nil {
		return err
	}
	if !matches {
		s.attempts.RecordFailure(user.Email)
		return ErrWrongPassword
	}
	s.attempts.Reset(user.Email)
	return nil
}
