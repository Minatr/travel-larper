package models_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

func createAdmin(t *testing.T, queries *models.Queries, email string) models.User {
	t.Helper()
	ctx := context.Background()
	if _, _, err := queries.InsertAdmin(ctx, email, "hash"); err != nil {
		t.Fatalf("insert admin: %v", err)
	}
	admin, err := queries.GetUserByEmail(ctx, email)
	if err != nil {
		t.Fatalf("get admin: %v", err)
	}
	return admin
}

func assertRows(t *testing.T, step string, rows int64, err error, want int64) {
	t.Helper()
	if err != nil || rows != want {
		t.Fatalf("%s = %d rows, %v, want %d rows", step, rows, err, want)
	}
}

func TestTotpEnrollment(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	admin := createAdmin(t, queries, "admin@example.com")

	rows, err := queries.EnableTotp(ctx, models.EnableTotpParams{ID: admin.ID, TotpLastStep: new(int64(100))})
	assertRows(t, "enable before any secret", rows, err, 0)
	rows, err = queries.StartTotpEnrollment(ctx, models.StartTotpEnrollmentParams{ID: admin.ID, TotpSecret: new("A")})
	assertRows(t, "start", rows, err, 1)
	rows, err = queries.StartTotpEnrollment(ctx, models.StartTotpEnrollmentParams{ID: admin.ID, TotpSecret: new("B")})
	assertRows(t, "start again before confirming", rows, err, 1)
	rows, err = queries.EnableTotp(ctx, models.EnableTotpParams{ID: admin.ID, TotpLastStep: new(int64(100))})
	assertRows(t, "enable", rows, err, 1)
	rows, err = queries.StartTotpEnrollment(ctx, models.StartTotpEnrollmentParams{ID: admin.ID, TotpSecret: new("C")})
	assertRows(t, "start once enabled", rows, err, 0)

	user, err := queries.GetUserByID(ctx, admin.ID)
	if err != nil {
		t.Fatalf("get user: %v", err)
	}
	if user.TotpSecret == nil || *user.TotpSecret != "B" || user.TotpEnabledAt == nil {
		t.Fatalf("secret, enabled at = %v, %v, want B and a date", user.TotpSecret, user.TotpEnabledAt)
	}
}

func TestUseTotpStepRefusesReplays(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	admin := createAdmin(t, queries, "admin@example.com")
	if _, err := queries.StartTotpEnrollment(
		ctx,
		models.StartTotpEnrollmentParams{ID: admin.ID, TotpSecret: new("A")},
	); err != nil {
		t.Fatalf("start: %v", err)
	}
	if _, err := queries.EnableTotp(
		ctx,
		models.EnableTotpParams{ID: admin.ID, TotpLastStep: new(int64(100))},
	); err != nil {
		t.Fatalf("enable: %v", err)
	}

	tests := []struct {
		name     string
		step     int64
		wantRows int64
	}{
		{name: "step of the enrollment code", step: 100, wantRows: 0},
		{name: "older step", step: 99, wantRows: 0},
		{name: "next step", step: 101, wantRows: 1},
		{name: "same step again", step: 101, wantRows: 0},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rows, err := queries.UseTotpStep(ctx, models.UseTotpStepParams{ID: admin.ID, TotpLastStep: &tt.step})
			assertRows(t, "use step", rows, err, tt.wantRows)
		})
	}
}

func TestResetTotp(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	admin := createAdmin(t, queries, "admin@example.com")
	sessionID, err := queries.CreateSession(
		ctx,
		models.CreateSessionParams{
			UserID:    admin.ID,
			TokenHash: []byte("admin-token"),
			ExpiresAt: time.Now().Add(time.Hour),
		},
	)
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	if err := queries.VerifyAdminSession(ctx, sessionID); err != nil {
		t.Fatalf("verify session: %v", err)
	}
	if _, err := queries.StartTotpEnrollment(
		ctx,
		models.StartTotpEnrollmentParams{ID: admin.ID, TotpSecret: new("A")},
	); err != nil {
		t.Fatalf("start: %v", err)
	}
	if _, err := queries.CreateUser(
		ctx,
		models.CreateUserParams{Email: "bob@example.com", PasswordHash: "hash"},
	); err != nil {
		t.Fatalf("create user: %v", err)
	}

	tests := []struct {
		name    string
		email   string
		wantID  uuid.UUID
		wantErr error
	}{
		{name: "admin, other case", email: "Admin@Example.com", wantID: admin.ID},
		{name: "user who is not an admin", email: "bob@example.com", wantErr: pgx.ErrNoRows},
		{name: "unknown email", email: "alice@example.com", wantErr: pgx.ErrNoRows},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			id, err := queries.ResetTotp(ctx, tt.email)
			if !errors.Is(err, tt.wantErr) || id != tt.wantID {
				t.Fatalf("ResetTotp() = %v, %v, want %v, %v", id, err, tt.wantID, tt.wantErr)
			}
		})
	}
	user, err := queries.GetUserByID(ctx, admin.ID)
	if err != nil || user.TotpSecret != nil || user.TotpEnabledAt != nil || user.TotpLastStep != nil {
		t.Fatalf("after reset = %+v, %v, want no two-factor data", user, err)
	}
	row, _, err := queries.FindSessionUser(ctx, []byte("admin-token"))
	if err != nil || row.AdminVerifiedAt != nil {
		t.Fatalf("session verified at after reset = %v, %v, want nil", row.AdminVerifiedAt, err)
	}
}

func TestAdminSessionVerification(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	createSession(t, queries, "token", time.Now().Add(time.Hour))
	row, _, err := queries.FindSessionUser(ctx, []byte("token"))
	if err != nil || row.AdminVerifiedAt != nil {
		t.Fatalf("new session verified at = %v, %v, want nil", row.AdminVerifiedAt, err)
	}

	if err := queries.VerifyAdminSession(ctx, row.SessionID); err != nil {
		t.Fatalf("verify: %v", err)
	}
	row, _, err = queries.FindSessionUser(ctx, []byte("token"))
	if err != nil || row.AdminVerifiedAt == nil {
		t.Fatalf("verified at = %v, %v, want a date", row.AdminVerifiedAt, err)
	}

}
