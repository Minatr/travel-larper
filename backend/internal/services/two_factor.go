package services

import (
	"context"
	"crypto/subtle"
	"fmt"
	"regexp"
	"time"

	"github.com/google/uuid"
	"github.com/pquerna/otp"
	"github.com/pquerna/otp/totp"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// Two-factor states of an admin session, as in CurrentUser.twoFactor.
const (
	TwoFactorNotEnrolled = "not_enrolled"
	TwoFactorRequired    = "required"
	TwoFactorVerified    = "verified"
)

const (
	// The TOTP defaults that every authenticator app supports.
	totpPeriod = 30 * time.Second
	totpDigits = otp.DigitsSix
	// One step before and after the current one: a phone clock up to 30 seconds off still works.
	totpSkewSteps = 1
)

var totpCodePattern = regexp.MustCompile(`^[0-9]{6}$`)

// twoFactorState tells whether the admin routes are open to a session: verified for verification after a code.
// It is empty for a user who is not an admin.
func twoFactorState(role string, enabledAt, verifiedAt *time.Time, now time.Time, verification time.Duration) string {
	switch {
	case role != RoleAdmin:
		return ""
	case enabledAt == nil:
		return TwoFactorNotEnrolled
	case verifiedAt == nil || now.Sub(*verifiedAt) >= verification:
		return TwoFactorRequired
	default:
		return TwoFactorVerified
	}
}

// CheckAdminAccess returns nil when the session user may use the admin routes: an admin who entered a code recently.
func CheckAdminAccess(user SessionUser) error {
	if err := CheckAdmin(user.Role); err != nil {
		return err
	}
	switch user.TwoFactor {
	case TwoFactorVerified:
		return nil
	case TwoFactorNotEnrolled:
		return ErrTwoFactorNotEnrolled
	default:
		return ErrTwoFactorRequired
	}
}

// TwoFactorStore reads and writes the two-factor data of the admins.
type TwoFactorStore interface {
	GetUserByID(ctx context.Context, id uuid.UUID) (models.User, error)
	StartTotpEnrollment(ctx context.Context, arg models.StartTotpEnrollmentParams) (int64, error)
	EnableTotp(ctx context.Context, arg models.EnableTotpParams) (int64, error)
	UseTotpStep(ctx context.Context, arg models.UseTotpStepParams) (int64, error)
	VerifyAdminSession(ctx context.Context, id uuid.UUID) error
}

// TwoFactorEnrollment is what an admin scans, or types, in an authenticator app.
type TwoFactorEnrollment struct {
	Secret string
	// URI is the otpauth:// URI that the QR code holds.
	URI string
}

// TwoFactorService enrolls the admins in TOTP and verifies their codes. Wrong codes are counted per account, whatever
// the IP. The enrollment only runs on the server (make create-admin, make reset-admin-2fa): someone who stole an admin
// password cannot tie their own phone to the account.
type TwoFactorService struct {
	store    TwoFactorStore
	attempts *LoginAttempts
	issuer   string
	now      func() time.Time
}

// NewTwoFactorService creates a TwoFactorService; issuer is the name the authenticator apps show.
func NewTwoFactorService(store TwoFactorStore, attempts *LoginAttempts, issuer string) *TwoFactorService {
	return &TwoFactorService{store: store, attempts: attempts, issuer: issuer, now: time.Now}
}

// StartEnrollment creates a new secret for an admin who has not enabled two-factor authentication yet.
func (s *TwoFactorService) StartEnrollment(
	ctx context.Context,
	adminID uuid.UUID,
	email string,
) (TwoFactorEnrollment, error) {
	key, err := totp.Generate(totp.GenerateOpts{
		Issuer:      s.issuer,
		AccountName: email,
		Period:      uint(totpPeriod.Seconds()),
		Digits:      totpDigits,
	})
	if err != nil {
		return TwoFactorEnrollment{}, fmt.Errorf("start two-factor enrollment: %w", err)
	}
	secret := key.Secret()
	updated, err := s.store.StartTotpEnrollment(
		ctx,
		models.StartTotpEnrollmentParams{ID: adminID, TotpSecret: &secret},
	)
	if err != nil {
		return TwoFactorEnrollment{}, fmt.Errorf("start two-factor enrollment: %w", err)
	}
	if updated == 0 {
		return TwoFactorEnrollment{}, ErrTwoFactorAlreadyEnrolled
	}
	return TwoFactorEnrollment{Secret: secret, URI: key.URL()}, nil
}

// ConfirmEnrollment enables two-factor authentication with a first code, which proves the phone holds the secret.
func (s *TwoFactorService) ConfirmEnrollment(ctx context.Context, adminID uuid.UUID, code string) error {
	admin, err := s.store.GetUserByID(ctx, adminID)
	if err != nil {
		return fmt.Errorf("confirm two-factor enrollment: %w", err)
	}
	if admin.TotpEnabledAt != nil {
		return ErrTwoFactorAlreadyEnrolled
	}
	if admin.TotpSecret == nil {
		return ErrTwoFactorNotEnrolled
	}
	step, ok := s.matchCode(admin.Email, *admin.TotpSecret, code)
	if !ok {
		return ErrInvalidTwoFactorCode
	}
	enabled, err := s.store.EnableTotp(ctx, models.EnableTotpParams{ID: adminID, TotpLastStep: &step})
	if err != nil {
		return fmt.Errorf("confirm two-factor enrollment: %w", err)
	}
	if enabled == 0 {
		return ErrTwoFactorAlreadyEnrolled
	}
	return nil
}

// Verify checks a code of an enrolled admin and verifies the session. A code is accepted once only.
func (s *TwoFactorService) Verify(ctx context.Context, user SessionUser, code string) error {
	admin, err := s.loadAdmin(ctx, user)
	if err != nil {
		return err
	}
	if admin.TotpEnabledAt == nil || admin.TotpSecret == nil {
		return ErrTwoFactorNotEnrolled
	}
	step, ok := s.matchCode(user.Email, *admin.TotpSecret, code)
	if !ok {
		return ErrInvalidTwoFactorCode
	}
	used, err := s.store.UseTotpStep(ctx, models.UseTotpStepParams{ID: user.ID, TotpLastStep: &step})
	if err != nil {
		return fmt.Errorf("verify two-factor code: %w", err)
	}
	if used == 0 {
		s.attempts.RecordFailure(user.Email)
		return ErrInvalidTwoFactorCode
	}
	return s.verifySession(ctx, user)
}

// loadAdmin returns the account of an admin who may still try a code.
func (s *TwoFactorService) loadAdmin(ctx context.Context, user SessionUser) (models.User, error) {
	if err := CheckAdmin(user.Role); err != nil {
		return models.User{}, err
	}
	if s.attempts.Blocked(user.Email) {
		return models.User{}, ErrTooManyTwoFactorFailures
	}
	admin, err := s.store.GetUserByID(ctx, user.ID)
	if err != nil {
		return models.User{}, fmt.Errorf("load admin: %w", err)
	}
	return admin, nil
}

// matchCode returns the time step of code when it is valid now, give or take totpSkewSteps; a wrong code counts as a
// failure of the account.
func (s *TwoFactorService) matchCode(email, secret, code string) (int64, bool) {
	if totpCodePattern.MatchString(code) {
		now := s.now()
		for skew := -totpSkewSteps; skew <= totpSkewSteps; skew++ {
			at := now.Add(time.Duration(skew) * totpPeriod)
			expected, err := totp.GenerateCodeCustom(secret, at, totp.ValidateOpts{
				Period:    uint(totpPeriod.Seconds()),
				Digits:    totpDigits,
				Algorithm: otp.AlgorithmSHA1,
			})
			if err == nil && subtle.ConstantTimeCompare([]byte(expected), []byte(code)) == 1 {
				return at.Unix() / int64(totpPeriod.Seconds()), true
			}
		}
	}
	s.attempts.RecordFailure(email)
	return 0, false
}

func (s *TwoFactorService) verifySession(ctx context.Context, user SessionUser) error {
	if err := s.store.VerifyAdminSession(ctx, user.SessionID); err != nil {
		return fmt.Errorf("verify admin session: %w", err)
	}
	s.attempts.Reset(user.Email)
	return nil
}

// TwoFactorResetter clears the two-factor authentication of an admin, with the verification of its sessions.
type TwoFactorResetter interface {
	ResetAdminTotp(ctx context.Context, email string) (uuid.UUID, bool, error)
}

// ResetTwoFactor clears the two-factor authentication of an admin who lost the phone (make reset-admin-2fa), and
// returns the admin id so the command can enroll a new phone. The admin sessions lose their verification at once.
func ResetTwoFactor(ctx context.Context, store TwoFactorResetter, email string) (uuid.UUID, error) {
	id, found, err := store.ResetAdminTotp(ctx, email)
	if err != nil {
		return uuid.UUID{}, fmt.Errorf("reset two-factor authentication: %w", err)
	}
	if !found {
		return uuid.UUID{}, ErrAdminNotFound
	}
	return id, nil
}
