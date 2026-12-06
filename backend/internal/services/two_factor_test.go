package services

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/pquerna/otp/totp"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// fakeTwoFactorStore applies the same conditions as the SQL queries of users.sql.
type fakeTwoFactorStore struct {
	user     models.User
	verified []uuid.UUID
}

func (s *fakeTwoFactorStore) GetUserByID(context.Context, uuid.UUID) (models.User, error) {
	return s.user, nil
}

func (s *fakeTwoFactorStore) StartTotpEnrollment(
	_ context.Context,
	arg models.StartTotpEnrollmentParams,
) (int64, error) {
	if s.user.TotpEnabledAt != nil {
		return 0, nil
	}
	s.user.TotpSecret = arg.TotpSecret
	return 1, nil
}

func (s *fakeTwoFactorStore) EnableTotp(_ context.Context, arg models.EnableTotpParams) (int64, error) {
	if s.user.TotpSecret == nil || s.user.TotpEnabledAt != nil {
		return 0, nil
	}
	s.user.TotpEnabledAt, s.user.TotpLastStep = &testNow, arg.TotpLastStep
	return 1, nil
}

func (s *fakeTwoFactorStore) UseTotpStep(_ context.Context, arg models.UseTotpStepParams) (int64, error) {
	if s.user.TotpEnabledAt == nil || (s.user.TotpLastStep != nil && *s.user.TotpLastStep >= *arg.TotpLastStep) {
		return 0, nil
	}
	s.user.TotpLastStep = arg.TotpLastStep
	return 1, nil
}

func (s *fakeTwoFactorStore) VerifyAdminSession(_ context.Context, id uuid.UUID) error {
	s.verified = append(s.verified, id)
	return nil
}

const testMaxTwoFactorFailures = 3

var testAdmin = SessionUser{
	ID:        uuid.New(),
	Email:     "admin@example.com",
	Status:    AccountActive,
	Role:      RoleAdmin,
	SessionID: uuid.New(),
}

func newTestTwoFactorService(store TwoFactorStore) *TwoFactorService {
	service := NewTwoFactorService(store, NewLoginAttempts(testMaxTwoFactorFailures, time.Hour, 100), "Travel Larper")
	service.now = func() time.Time { return testNow }
	return service
}

func codeAt(t *testing.T, secret string, at time.Time) string {
	t.Helper()
	code, err := totp.GenerateCode(secret, at)
	if err != nil {
		t.Fatalf("generate code: %v", err)
	}
	return code
}

// enrolledStore holds an admin whose two-factor authentication was enabled with the code of step lastStep.
func enrolledStore(t *testing.T, lastStep time.Time) (*fakeTwoFactorStore, string) {
	t.Helper()
	store := &fakeTwoFactorStore{}
	enrollment, err := newTestTwoFactorService(
		store,
	).StartEnrollment(context.Background(), testAdmin.ID, testAdmin.Email)
	if err != nil {
		t.Fatalf("start enrollment: %v", err)
	}
	step := lastStep.Unix() / int64(totpPeriod.Seconds())
	store.user.TotpEnabledAt, store.user.TotpLastStep = &testNow, &step
	return store, enrollment.Secret
}

func TestTwoFactorState(t *testing.T) {
	enabled := testNow.Add(-24 * time.Hour)
	recently := testNow.Add(-5 * time.Minute)
	tooLongAgo := testNow.Add(-15 * time.Minute)

	tests := []struct {
		name       string
		role       string
		enabledAt  *time.Time
		verifiedAt *time.Time
		want       string
	}{
		{name: "user", role: RoleUser, want: ""},
		{name: "admin not enrolled", role: RoleAdmin, want: TwoFactorNotEnrolled},
		{name: "admin never verified", role: RoleAdmin, enabledAt: &enabled, want: TwoFactorRequired},
		{
			name:       "admin verified 5 min ago",
			role:       RoleAdmin,
			enabledAt:  &enabled,
			verifiedAt: &recently,
			want:       TwoFactorVerified,
		},
		{
			name:       "admin verified 15 min ago",
			role:       RoleAdmin,
			enabledAt:  &enabled,
			verifiedAt: &tooLongAgo,
			want:       TwoFactorRequired,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := twoFactorState(tt.role, tt.enabledAt, tt.verifiedAt, testNow, 15*time.Minute)
			if got != tt.want {
				t.Fatalf("twoFactorState() = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestCheckAdminAccess(t *testing.T) {
	tests := []struct {
		name    string
		user    SessionUser
		wantErr error
	}{
		{name: "user", user: SessionUser{Role: RoleUser}, wantErr: ErrAdminRequired},
		{
			name:    "admin not enrolled",
			user:    SessionUser{Role: RoleAdmin, TwoFactor: TwoFactorNotEnrolled},
			wantErr: ErrTwoFactorNotEnrolled,
		},
		{
			name:    "admin without code",
			user:    SessionUser{Role: RoleAdmin, TwoFactor: TwoFactorRequired},
			wantErr: ErrTwoFactorRequired,
		},
		{name: "verified admin", user: SessionUser{Role: RoleAdmin, TwoFactor: TwoFactorVerified}, wantErr: nil},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := CheckAdminAccess(tt.user); !errors.Is(err, tt.wantErr) {
				t.Fatalf("CheckAdminAccess() = %v, want %v", err, tt.wantErr)
			}
		})
	}
}

func TestTwoFactorEnrollment(t *testing.T) {
	store := &fakeTwoFactorStore{}
	service := newTestTwoFactorService(store)
	ctx := context.Background()

	enrollment, err := service.StartEnrollment(ctx, testAdmin.ID, testAdmin.Email)
	if err != nil {
		t.Fatalf("start enrollment: %v", err)
	}
	if !strings.Contains(enrollment.URI, "secret="+enrollment.Secret) ||
		!strings.Contains(enrollment.URI, "issuer=Travel%20Larper") {
		t.Fatalf("enrollment = %+v, want an otpauth URI with the secret and the issuer", enrollment)
	}

	if err := service.ConfirmEnrollment(ctx, testAdmin.ID, "000000"); !errors.Is(err, ErrInvalidTwoFactorCode) {
		t.Fatalf("confirm with a wrong code = %v, want %v", err, ErrInvalidTwoFactorCode)
	}
	if err := service.ConfirmEnrollment(ctx, testAdmin.ID, codeAt(t, enrollment.Secret, testNow)); err != nil {
		t.Fatalf("confirm: %v", err)
	}
	if store.user.TotpEnabledAt == nil {
		t.Fatal("two-factor authentication not enabled after the confirmation")
	}

	if _, err := service.StartEnrollment(
		ctx,
		testAdmin.ID,
		testAdmin.Email,
	); !errors.Is(
		err,
		ErrTwoFactorAlreadyEnrolled,
	) {
		t.Fatalf("start again = %v, want %v", err, ErrTwoFactorAlreadyEnrolled)
	}
	if err := service.ConfirmEnrollment(
		ctx, testAdmin.ID, codeAt(t, enrollment.Secret, testNow),
	); !errors.Is(err, ErrTwoFactorAlreadyEnrolled) {
		t.Fatalf("confirm again = %v, want %v", err, ErrTwoFactorAlreadyEnrolled)
	}
}

func TestTwoFactorConfirmWithoutEnrollment(t *testing.T) {
	err := newTestTwoFactorService(
		&fakeTwoFactorStore{},
	).ConfirmEnrollment(context.Background(), testAdmin.ID, "123456")

	if !errors.Is(err, ErrTwoFactorNotEnrolled) {
		t.Fatalf("ConfirmEnrollment() = %v, want %v", err, ErrTwoFactorNotEnrolled)
	}
}

func TestTwoFactorVerify(t *testing.T) {
	tests := []struct {
		name    string
		user    SessionUser
		codeAt  time.Duration
		code    string
		wantErr error
	}{
		{name: "current code", user: testAdmin, codeAt: 0},
		{name: "phone 30 s late", user: testAdmin, codeAt: -totpPeriod},
		{name: "phone 30 s early", user: testAdmin, codeAt: totpPeriod},
		{name: "phone 60 s late", user: testAdmin, codeAt: -2 * totpPeriod, wantErr: ErrInvalidTwoFactorCode},
		{name: "not a 6-digit code", user: testAdmin, code: "12345a", wantErr: ErrInvalidTwoFactorCode},
		{name: "user who is not an admin", user: SessionUser{Role: RoleUser}, wantErr: ErrAdminRequired},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// The last accepted code is from 2 steps ago.
			store, secret := enrolledStore(t, testNow.Add(-2*totpPeriod))
			code := tt.code
			if code == "" {
				code = codeAt(t, secret, testNow.Add(tt.codeAt))
			}

			err := newTestTwoFactorService(store).Verify(context.Background(), tt.user, code)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Verify() = %v, want %v", err, tt.wantErr)
			}
			if wantVerified := tt.wantErr == nil; (len(store.verified) == 1) != wantVerified {
				t.Fatalf("verified sessions = %v, want verified: %v", store.verified, wantVerified)
			}
		})
	}
}

func TestTwoFactorVerifyRefusesTheSameCodeTwice(t *testing.T) {
	store, secret := enrolledStore(t, testNow.Add(-time.Hour))
	service := newTestTwoFactorService(store)
	code := codeAt(t, secret, testNow)

	if err := service.Verify(context.Background(), testAdmin, code); err != nil {
		t.Fatalf("first use: %v", err)
	}
	if err := service.Verify(context.Background(), testAdmin, code); !errors.Is(err, ErrInvalidTwoFactorCode) {
		t.Fatalf("second use = %v, want %v", err, ErrInvalidTwoFactorCode)
	}
}

func TestTwoFactorVerifyBlocksAfterTooManyWrongCodes(t *testing.T) {
	store, secret := enrolledStore(t, testNow.Add(-time.Hour))
	service := newTestTwoFactorService(store)
	ctx := context.Background()

	for range testMaxTwoFactorFailures {
		if err := service.Verify(ctx, testAdmin, "000000"); !errors.Is(err, ErrInvalidTwoFactorCode) {
			t.Fatalf("wrong code = %v, want %v", err, ErrInvalidTwoFactorCode)
		}
	}
	err := service.Verify(ctx, testAdmin, codeAt(t, secret, testNow))

	if !errors.Is(err, ErrTooManyTwoFactorFailures) {
		t.Fatalf("right code after the limit = %v, want %v", err, ErrTooManyTwoFactorFailures)
	}
}

func TestTwoFactorVerifyWithoutEnrollment(t *testing.T) {
	err := newTestTwoFactorService(&fakeTwoFactorStore{}).Verify(context.Background(), testAdmin, "123456")

	if !errors.Is(err, ErrTwoFactorNotEnrolled) {
		t.Fatalf("Verify() = %v, want %v", err, ErrTwoFactorNotEnrolled)
	}
}

type fakeTwoFactorResetter struct {
	found bool
}

func (r fakeTwoFactorResetter) ResetAdminTotp(context.Context, string) (uuid.UUID, bool, error) {
	return testAdmin.ID, r.found, nil
}

func TestResetTwoFactor(t *testing.T) {
	tests := []struct {
		name    string
		found   bool
		wantID  uuid.UUID
		wantErr error
	}{
		{name: "admin", found: true, wantID: testAdmin.ID},
		{name: "no such admin", found: false, wantErr: ErrAdminNotFound},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			id, err := ResetTwoFactor(context.Background(), fakeTwoFactorResetter{found: tt.found}, "admin@example.com")

			if !errors.Is(err, tt.wantErr) || id != tt.wantID {
				t.Fatalf("ResetTwoFactor() = %v, %v, want %v, %v", id, err, tt.wantID, tt.wantErr)
			}
		})
	}
}
