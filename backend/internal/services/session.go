package services

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// 256 random bits: a token that cannot be guessed, so a fast SHA-256 is
// enough to store it (argon2id is for low-entropy passwords).
const sessionTokenBytes = 32

// SessionStore reads and writes users and sessions.
type SessionStore interface {
	FindUserByEmail(ctx context.Context, email string) (models.User, bool, error)
	CreateSession(ctx context.Context, arg models.CreateSessionParams) (uuid.UUID, error)
	FindSessionUser(ctx context.Context, tokenHash []byte) (models.GetSessionUserRow, bool, error)
	ExtendSession(ctx context.Context, arg models.ExtendSessionParams) error
	DeleteSession(ctx context.Context, tokenHash []byte) error
	DeleteExpiredSessions(ctx context.Context) error
}

// PasswordVerifier checks a password against a stored hash.
type PasswordVerifier interface {
	Verify(ctx context.Context, password, encoded string) (bool, error)
	SimulateVerify(ctx context.Context, password string) error
}

// SessionUser is the user a session belongs to, with the session it came from. TwoFactor is one of the TwoFactor*
// states for an admin, empty for a user.
type SessionUser struct {
	ID          uuid.UUID
	DisplayName string
	Email       string
	Status      string
	Role        string
	SessionID   uuid.UUID
	TwoFactor   string
	// ActivatedAt is nil while no admin ever approved the account.
	ActivatedAt *time.Time
	// Language is the language chosen in the profile, nil until the user picks one.
	Language *string
	// PhotoID names the profile photo, nil without one.
	PhotoID *string
}

// Session is an open session. Renewed tells that its expiry moved, so the
// cookie must be sent again.
type Session struct {
	Token     string
	ExpiresAt time.Time
	User      SessionUser
	Renewed   bool
}

// SessionService opens, checks and closes sessions. A session expires after idleTimeout without activity; the admin
// routes of a session stay open adminVerification after a two-factor code.
type SessionService struct {
	store             SessionStore
	passwords         PasswordVerifier
	attempts          *LoginAttempts
	idleTimeout       time.Duration
	adminVerification time.Duration
	now               func() time.Time
}

// NewSessionService creates a SessionService.
func NewSessionService(
	store SessionStore,
	passwords PasswordVerifier,
	attempts *LoginAttempts,
	idleTimeout, adminVerification time.Duration,
) *SessionService {
	return &SessionService{
		store:             store,
		passwords:         passwords,
		attempts:          attempts,
		idleTimeout:       idleTimeout,
		adminVerification: adminVerification,
		now:               time.Now,
	}
}

// Login checks the credentials and opens a session, whatever the account
// status. The browser's previous session, if any, is closed so it does not
// linger until it expires; a failed login leaves it open.
func (s *SessionService) Login(ctx context.Context, email, password, previousToken string) (Session, error) {
	// Checked before any hash, and counted for unknown emails too, so a block
	// does not tell which accounts exist.
	if s.attempts.Blocked(email) {
		return Session{}, ErrTooManyLoginFailures
	}
	user, found, err := s.store.FindUserByEmail(ctx, strings.TrimSpace(email))
	if err != nil {
		return Session{}, fmt.Errorf("login: %w", err)
	}
	if !found {
		if err := s.passwords.SimulateVerify(ctx, password); err != nil {
			return Session{}, fmt.Errorf("login: %w", err)
		}
		s.attempts.RecordFailure(email)
		return Session{}, ErrInvalidCredentials
	}
	matches, err := s.passwords.Verify(ctx, password, user.PasswordHash)
	if err != nil {
		return Session{}, fmt.Errorf("login: %w", err)
	}
	if !matches {
		s.attempts.RecordFailure(email)
		return Session{}, ErrInvalidCredentials
	}
	s.attempts.Reset(email)

	if err := s.store.DeleteExpiredSessions(ctx); err != nil {
		return Session{}, fmt.Errorf("login: %w", err)
	}
	if err := s.Logout(ctx, previousToken); err != nil {
		return Session{}, fmt.Errorf("login: %w", err)
	}
	token, tokenHash, err := newSessionToken()
	if err != nil {
		return Session{}, fmt.Errorf("login: %w", err)
	}
	now := s.now()
	expiresAt := now.Add(s.idleTimeout)
	sessionID, err := s.store.CreateSession(
		ctx,
		models.CreateSessionParams{UserID: user.ID, TokenHash: tokenHash, ExpiresAt: expiresAt},
	)
	if err != nil {
		return Session{}, fmt.Errorf("login: %w", err)
	}
	return Session{
		Token:     token,
		ExpiresAt: expiresAt,
		User: SessionUser{
			ID:          user.ID,
			DisplayName: user.DisplayName,
			Email:       user.Email,
			Status:      user.Status,
			Role:        user.Role,
			SessionID:   sessionID,
			TwoFactor:   twoFactorState(user.Role, user.TotpEnabledAt, nil, now, s.adminVerification),
			ActivatedAt: user.ActivatedAt,
			Language:    user.Language,
			PhotoID:     user.PhotoID,
		},
	}, nil
}

// Authenticate returns the session of token. The expiry only moves once
// less than half of idleTimeout is left, to avoid a write on every request.
func (s *SessionService) Authenticate(ctx context.Context, token string) (Session, error) {
	if token == "" {
		return Session{}, ErrInvalidSession
	}
	row, found, err := s.store.FindSessionUser(ctx, hashSessionToken(token))
	if err != nil {
		return Session{}, fmt.Errorf("authenticate: %w", err)
	}
	if !found {
		return Session{}, ErrInvalidSession
	}

	now := s.now()
	session := Session{
		Token:     token,
		ExpiresAt: row.ExpiresAt,
		User: SessionUser{
			ID:          row.UserID,
			DisplayName: row.DisplayName,
			Email:       row.Email,
			Status:      row.Status,
			Role:        row.Role,
			SessionID:   row.SessionID,
			TwoFactor:   twoFactorState(row.Role, row.TotpEnabledAt, row.AdminVerifiedAt, now, s.adminVerification),
			ActivatedAt: row.ActivatedAt,
			Language:    row.Language,
			PhotoID:     row.PhotoID,
		},
	}
	if row.ExpiresAt.Sub(now) >= s.idleTimeout/2 {
		return session, nil
	}
	session.ExpiresAt = now.Add(s.idleTimeout)
	session.Renewed = true
	if err := s.store.ExtendSession(
		ctx,
		models.ExtendSessionParams{ID: row.SessionID, ExpiresAt: session.ExpiresAt},
	); err != nil {
		return Session{}, fmt.Errorf("authenticate: %w", err)
	}
	return session, nil
}

// Logout closes the session of token; an empty or unknown token is not an
// error.
func (s *SessionService) Logout(ctx context.Context, token string) error {
	if token == "" {
		return nil
	}
	if err := s.store.DeleteSession(ctx, hashSessionToken(token)); err != nil {
		return fmt.Errorf("logout: %w", err)
	}
	return nil
}

func newSessionToken() (string, []byte, error) {
	random := make([]byte, sessionTokenBytes)
	if _, err := rand.Read(random); err != nil {
		return "", nil, fmt.Errorf("generate session token: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(random)
	return token, hashSessionToken(token), nil
}

func hashSessionToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}
