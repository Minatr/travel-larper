package services

import (
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"image/png"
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
	qrCodeSize    = 256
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
	URI    string
	// QRCode is a PNG data URL.
	QRCode string
}

// TwoFactorService enrolls the admins in TOTP and verifies their codes. Wrong codes are counted per account, whatever
// the IP.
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
func (s *TwoFactorService) StartEnrollment(ctx context.Context, user SessionUser) (TwoFactorEnrollment, error) {
	if err := CheckAdmin(user.Role); err != nil {
		return TwoFactorEnrollment{}, err
	}
	key, err := totp.Generate(totp.GenerateOpts{
		Issuer:      s.issuer,
		AccountName: user.Email,
		Period:      uint(totpPeriod.Seconds()),
		Digits:      totpDigits,
	})
	if err != nil {
		return TwoFactorEnrollment{}, fmt.Errorf("start two-factor enrollment: %w", err)
	}
	secret := key.Secret()
	updated, err := s.store.StartTotpEnrollment(
		ctx,
		models.StartTotpEnrollmentParams{ID: user.ID, TotpSecret: &secret},
	)
	if err != nil {
		return TwoFactorEnrollment{}, fmt.Errorf("start two-factor enrollment: %w", err)
	}
	if updated == 0 {
		return TwoFactorEnrollment{}, ErrTwoFactorAlreadyEnrolled
	}
	qrCode, err := qrCodeDataURL(key)
	if err != nil {
		return TwoFactorEnrollment{}, fmt.Errorf("start two-factor enrollment: %w", err)
	}
	return TwoFactorEnrollment{Secret: secret, URI: key.URL(), QRCode: qrCode}, nil
}

// ConfirmEnrollment enables two-factor authentication with a first code, then verifies the session.
func (s *TwoFactorService) ConfirmEnrollment(ctx context.Context, user SessionUser, code string) error {
	admin, err := s.loadAdmin(ctx, user)
	if err != nil {
		return err
	}
	if admin.TotpEnabledAt != nil {
		return ErrTwoFactorAlreadyEnrolled
	}
	if admin.TotpSecret == nil {
		return ErrInvalidTwoFactorCode
	}
	step, ok := s.matchCode(user, *admin.TotpSecret, code)
	if !ok {
		return ErrInvalidTwoFactorCode
	}
	enabled, err := s.store.EnableTotp(ctx, models.EnableTotpParams{ID: user.ID, TotpLastStep: &step})
	if err != nil {
		return fmt.Errorf("confirm two-factor enrollment: %w", err)
	}
	if enabled == 0 {
		return ErrTwoFactorAlreadyEnrolled
	}
	return s.verifySession(ctx, user)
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
	step, ok := s.matchCode(user, *admin.TotpSecret, code)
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
func (s *TwoFactorService) matchCode(user SessionUser, secret, code string) (int64, bool) {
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
	s.attempts.RecordFailure(user.Email)
	return 0, false
}

func (s *TwoFactorService) verifySession(ctx context.Context, user SessionUser) error {
	if err := s.store.VerifyAdminSession(ctx, user.SessionID); err != nil {
		return fmt.Errorf("verify admin session: %w", err)
	}
	s.attempts.Reset(user.Email)
	return nil
}

func qrCodeDataURL(key *otp.Key) (string, error) {
	image, err := key.Image(qrCodeSize, qrCodeSize)
	if err != nil {
		return "", fmt.Errorf("draw QR code: %w", err)
	}
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, image); err != nil {
		return "", fmt.Errorf("encode QR code: %w", err)
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(encoded.Bytes()), nil
}

// TwoFactorResetter clears the two-factor authentication of an admin and the verification of its sessions.
type TwoFactorResetter interface {
	ResetAdminTotp(ctx context.Context, email string) (uuid.UUID, bool, error)
	ClearAdminVerifications(ctx context.Context, userID uuid.UUID) error
}

// ResetTwoFactor lets an admin who lost the phone enroll again (make reset-admin-2fa). Its sessions lose their
// verification, so the admin routes need the new code.
func ResetTwoFactor(ctx context.Context, store TwoFactorResetter, email string) error {
	id, found, err := store.ResetAdminTotp(ctx, email)
	if err != nil {
		return fmt.Errorf("reset two-factor authentication: %w", err)
	}
	if !found {
		return ErrAdminNotFound
	}
	if err := store.ClearAdminVerifications(ctx, id); err != nil {
		return fmt.Errorf("reset two-factor authentication: %w", err)
	}
	return nil
}
