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
	SetUserDisplayName(ctx context.Context, arg models.SetUserDisplayNameParams) error
	ReplacePassword(ctx context.Context, arg models.ReplacePasswordParams) error
	DeleteOwnAccount(ctx context.Context, id uuid.UUID) (int64, error)
}

// PhotoFiles deletes the file of a photo nobody points to any more (ProfilePhotoService).
type PhotoFiles interface {
	DeleteFile(ctx context.Context, userID uuid.UUID, photoID string)
}

// AccountSettingsService changes the settings of one's own account: language, password, and its deletion. A wrong
// password counts as a failed login on the account, so a stolen session cannot be used to guess it.
type AccountSettingsService struct {
	store     AccountSettingsStore
	passwords PasswordVerifier
	hasher    Hasher
	attempts  *LoginAttempts
	photos    PhotoFiles
}

// NewAccountSettingsService creates an AccountSettingsService. attempts is the counter of the logins; photos deletes
// the photo of a deleted account.
func NewAccountSettingsService(
	store AccountSettingsStore,
	passwords PasswordVerifier,
	hasher Hasher,
	attempts *LoginAttempts,
	photos PhotoFiles,
) *AccountSettingsService {
	return &AccountSettingsService{
		store:     store,
		passwords: passwords,
		hasher:    hasher,
		attempts:  attempts,
		photos:    photos,
	}
}

// SetLanguage saves the language of the interface chosen by the user, one of those the API accepts.
func (s *AccountSettingsService) SetLanguage(ctx context.Context, userID uuid.UUID, language string) error {
	if err := s.store.SetUserLanguage(ctx, models.SetUserLanguageParams{ID: userID, Language: &language}); err != nil {
		return fmt.Errorf("set language: %w", err)
	}
	return nil
}

// Rename gives the user a new name, checked and trimmed as at sign-up, and returns it as saved.
func (s *AccountSettingsService) Rename(ctx context.Context, userID uuid.UUID, raw string) (string, error) {
	name, err := normalizeDisplayName(raw)
	if err != nil {
		return "", err
	}
	params := models.SetUserDisplayNameParams{ID: userID, DisplayName: name}
	if err := s.store.SetUserDisplayName(ctx, params); err != nil {
		return "", fmt.Errorf("rename: %w", err)
	}
	return name, nil
}

// ChangePassword replaces the password once the current one is confirmed, and closes the account's other sessions:
// the session of user stays open.
func (s *AccountSettingsService) ChangePassword(ctx context.Context, user SessionUser, current, next string) error {
	if err := checkPassword(next); err != nil {
		return err
	}
	if _, err := s.confirmPassword(ctx, user, current); err != nil {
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

// DeleteAccount deletes the account of user for good once its password is confirmed, its photo included. Only an
// active or pending user can: a refused or suspended account stays, so that the decision holds, and an admin is
// deleted on the server (make delete-admin).
func (s *AccountSettingsService) DeleteAccount(ctx context.Context, user SessionUser, password string) error {
	if err := checkDeletable(user); err != nil {
		return err
	}
	stored, err := s.confirmPassword(ctx, user, password)
	if err != nil {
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
	if stored.PhotoID != nil {
		s.photos.DeleteFile(ctx, user.ID, *stored.PhotoID)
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

// confirmPassword checks password against the account's, under the same per-account limit as the logins, and returns
// the account as stored.
func (s *AccountSettingsService) confirmPassword(
	ctx context.Context,
	user SessionUser,
	password string,
) (models.User, error) {
	if s.attempts.Blocked(user.Email) {
		return models.User{}, ErrTooManyLoginFailures
	}
	stored, found, err := s.store.FindUserByID(ctx, user.ID)
	if err != nil {
		return models.User{}, err
	}
	if !found {
		// Deleted since the session was checked.
		return models.User{}, ErrInvalidSession
	}
	matches, err := s.passwords.Verify(ctx, password, stored.PasswordHash)
	if err != nil {
		return models.User{}, err
	}
	if !matches {
		s.attempts.RecordFailure(user.Email)
		return models.User{}, ErrWrongPassword
	}
	s.attempts.Reset(user.Email)
	return stored, nil
}
