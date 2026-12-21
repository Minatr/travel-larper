package models_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

func TestListAccounts(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	// Created in this order, so the newest is the last one.
	names := map[string]string{
		"old@example.com":     "Léa",
		"pending@example.com": "Tom",
		"new@example.com":     "50%_off",
		"refused@example.com": "Rob",
	}
	for _, email := range []string{"old@example.com", "pending@example.com", "new@example.com", "refused@example.com"} {
		params := models.CreateUserParams{Email: email, PasswordHash: "hash", DisplayName: names[email]}
		if _, err := queries.CreateUser(ctx, params); err != nil {
			t.Fatalf("create user: %v", err)
		}
		time.Sleep(10 * time.Millisecond)
	}
	pending, err := queries.GetUserByEmail(ctx, "pending@example.com")
	if err != nil {
		t.Fatalf("get pending@example.com: %v", err)
	}
	var newest models.User
	for _, email := range []string{"old@example.com", "new@example.com"} {
		user, err := queries.GetUserByEmail(ctx, email)
		if err != nil {
			t.Fatalf("get %s: %v", email, err)
		}
		if _, _, err := queries.ApplyAccountStatus(ctx, models.ChangeAccountStatusParams{
			AccountID: user.ID, FromStatus: "pending", ToStatus: "active",
		}); err != nil {
			t.Fatalf("activate %s: %v", email, err)
		}
		newest = user
	}
	// The newest account of all, but refused: it comes after the active ones.
	refused, err := queries.GetUserByEmail(ctx, "refused@example.com")
	if err != nil {
		t.Fatalf("get refused@example.com: %v", err)
	}
	if _, _, err := queries.ApplyAccountStatus(ctx, models.ChangeAccountStatusParams{
		AccountID: refused.ID, FromStatus: "pending", ToStatus: "refused",
	}); err != nil {
		t.Fatalf("refuse refused@example.com: %v", err)
	}
	active := "active"
	search := func(pattern string) *string { return &pattern }

	tests := []struct {
		name       string
		params     models.ListAccountsParams
		wantEmails []string
	}{
		{
			name:       "grouped by status, the newest first in each group",
			params:     models.ListAccountsParams{RowLimit: 10},
			wantEmails: []string{"pending@example.com", "new@example.com", "old@example.com", "refused@example.com"},
		},
		{
			name:       "filtered by status",
			params:     models.ListAccountsParams{Status: &active, RowLimit: 10},
			wantEmails: []string{"new@example.com", "old@example.com"},
		},
		{
			name:       "searched in the name, whatever the case",
			params:     models.ListAccountsParams{Search: search("TOM"), RowLimit: 10},
			wantEmails: []string{"pending@example.com"},
		},
		{
			name:       "searched in the name, accents aside",
			params:     models.ListAccountsParams{Search: search("lea"), RowLimit: 10},
			wantEmails: []string{"old@example.com"},
		},
		{
			name:       "searched in the email",
			params:     models.ListAccountsParams{Search: search("old@"), RowLimit: 10},
			wantEmails: []string{"old@example.com"},
		},
		{
			name:       "escaped wildcards only match themselves",
			params:     models.ListAccountsParams{Search: search(`0\%\_`), RowLimit: 10},
			wantEmails: []string{"new@example.com"},
		},
		{
			name:       "searched and filtered by status",
			params:     models.ListAccountsParams{Status: &active, Search: search("example"), RowLimit: 10},
			wantEmails: []string{"new@example.com", "old@example.com"},
		},
		{
			name: "after the pending accounts",
			params: models.ListAccountsParams{
				RowLimit:         10,
				HasCursor:        true,
				AfterStatusOrder: 3,
				AfterCreatedAt:   pending.CreatedAt,
				AfterID:          pending.ID,
			},
			wantEmails: []string{"new@example.com", "old@example.com", "refused@example.com"},
		},
		{
			name: "after an active account",
			params: models.ListAccountsParams{
				RowLimit:         10,
				HasCursor:        true,
				AfterStatusOrder: 2,
				AfterCreatedAt:   newest.CreatedAt,
				AfterID:          newest.ID,
			},
			wantEmails: []string{"old@example.com", "refused@example.com"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			accounts, err := queries.ListAccounts(ctx, tt.params)
			if err != nil {
				t.Fatalf("list accounts: %v", err)
			}
			var emails []string
			for _, account := range accounts {
				emails = append(emails, account.Email)
			}
			if len(emails) != len(tt.wantEmails) {
				t.Fatalf("emails = %v, want %v", emails, tt.wantEmails)
			}
			for i := range emails {
				if emails[i] != tt.wantEmails[i] {
					t.Fatalf("emails = %v, want %v", emails, tt.wantEmails)
				}
			}
		})
	}
}

func TestCountAccountsByStatus(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	for _, email := range []string{"a@example.com", "b@example.com", "c@example.com"} {
		params := models.CreateUserParams{Email: email, PasswordHash: "hash", DisplayName: "Someone"}
		if _, err := queries.CreateUser(ctx, params); err != nil {
			t.Fatalf("create user: %v", err)
		}
	}
	approved, err := queries.GetUserByEmail(ctx, "a@example.com")
	if err != nil {
		t.Fatalf("get a@example.com: %v", err)
	}
	if _, _, err := queries.ApplyAccountStatus(ctx, models.ChangeAccountStatusParams{
		AccountID: approved.ID, FromStatus: "pending", ToStatus: "active",
	}); err != nil {
		t.Fatalf("activate a@example.com: %v", err)
	}

	rows, err := queries.CountAccountsByStatus(ctx)
	if err != nil {
		t.Fatalf("count accounts: %v", err)
	}

	counts := map[string]int64{}
	for _, row := range rows {
		counts[row.Status] = row.Accounts
	}
	if len(counts) != 2 || counts["pending"] != 2 || counts["active"] != 1 {
		t.Fatalf("counts = %v, want 2 pending and 1 active, no other status", counts)
	}
}

func TestApplyAccountStatus(t *testing.T) {
	tests := []struct {
		name          string
		from, to      string
		closeSessions bool
		wantApplied   bool
		wantSession   bool
	}{
		{name: "refuse and close the sessions", from: "pending", to: "refused", closeSessions: true, wantApplied: true},
		{name: "approve and keep the sessions", from: "pending", to: "active", wantApplied: true, wantSession: true},
		{name: "status changed meanwhile", from: "active", to: "suspended", closeSessions: true, wantSession: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			queries := newQueries(t)
			ctx := context.Background()
			user := createSession(t, queries, "token", time.Now().Add(time.Hour))

			account, applied, err := queries.ApplyAccountStatus(ctx, models.ChangeAccountStatusParams{
				AccountID: user.ID, FromStatus: tt.from, ToStatus: tt.to, CloseSessions: tt.closeSessions,
			})

			if err != nil || applied != tt.wantApplied || (applied && account.Status != tt.to) {
				t.Fatalf("ApplyAccountStatus() = %+v, %v, %v, want applied: %v", account, applied, err, tt.wantApplied)
			}
			// The change of status is dated, apart from the sign-up.
			if applied && !account.StatusChangedAt.After(user.CreatedAt) {
				t.Fatalf("status changed at %v, want after the sign-up at %v", account.StatusChangedAt, user.CreatedAt)
			}
			if _, found, err := queries.FindSessionUser(ctx, []byte("token")); err != nil || found != tt.wantSession {
				t.Fatalf("session found = %v, %v, want %v", found, err, tt.wantSession)
			}
		})
	}
}

func TestApplyAccountStatusKeepsTheFirstApproval(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	user := createSession(t, queries, "token", time.Now().Add(time.Hour))
	activatedAt := func() *time.Time {
		t.Helper()
		row, found, err := queries.FindSessionUser(ctx, []byte("token"))
		if err != nil || !found {
			t.Fatalf("FindSessionUser() = %v, %v, want the session", found, err)
		}
		return row.ActivatedAt
	}
	apply := func(from, to string) {
		t.Helper()
		if _, applied, err := queries.ApplyAccountStatus(ctx, models.ChangeAccountStatusParams{
			AccountID: user.ID, FromStatus: from, ToStatus: to,
		}); err != nil || !applied {
			t.Fatalf("ApplyAccountStatus(%s to %s) = %v, %v, want applied", from, to, applied, err)
		}
	}

	if got := activatedAt(); got != nil {
		t.Fatalf("activated at %v while pending, want nil", got)
	}
	apply("pending", "active")
	first := activatedAt()
	if first == nil {
		t.Fatal("activated at nil after the approval, want its time")
	}
	time.Sleep(10 * time.Millisecond)
	apply("active", "suspended")
	apply("suspended", "active")
	if got := activatedAt(); got == nil || !got.Equal(*first) {
		t.Fatalf("activated at %v after a suspension, want the first approval %v", got, first)
	}
}

func TestCreateAdminIsActivated(t *testing.T) {
	admin, err := newQueries(t).CreateAdmin(context.Background(), models.CreateAdminParams{
		Email: "admin@example.com", PasswordHash: "hash",
	})
	if err != nil {
		t.Fatalf("CreateAdmin() error = %v", err)
	}
	if admin.ActivatedAt == nil || !admin.ActivatedAt.Equal(admin.CreatedAt) {
		t.Fatalf("admin activated at %v, want its creation %v", admin.ActivatedAt, admin.CreatedAt)
	}
}

func TestFindUserByID(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	user := createSession(t, queries, "token", time.Now().Add(time.Hour))

	if got, found, err := queries.FindUserByID(ctx, user.ID); err != nil || !found || got.Email != user.Email {
		t.Fatalf("FindUserByID(existing) = %+v, %v, %v, want the user", got, found, err)
	}
	if _, found, err := queries.FindUserByID(ctx, uuid.New()); err != nil || found {
		t.Fatalf("FindUserByID(unknown) = %v, %v, want false, nil", found, err)
	}
}

func TestOverviewQueries(t *testing.T) {
	pool := newMigratedPool(t)
	queries := models.New(pool)
	ctx := context.Background()

	if _, found, err := queries.FindOldestPendingSignup(ctx); err != nil || found {
		t.Fatalf("oldest pending signup found = %v, %v, want none in an empty table", found, err)
	}
	for _, email := range []string{"first@example.com", "second@example.com"} {
		if _, err := queries.CreateUser(ctx, models.CreateUserParams{Email: email, PasswordHash: "hash"}); err != nil {
			t.Fatalf("create user: %v", err)
		}
		time.Sleep(10 * time.Millisecond)
	}
	first, err := queries.GetUserByEmail(ctx, "first@example.com")
	if err != nil {
		t.Fatalf("get first@example.com: %v", err)
	}
	const age = "UPDATE users SET created_at = now() - interval '2 days' WHERE id = $1"
	if _, err := pool.Exec(ctx, age, first.ID); err != nil {
		t.Fatalf("age first@example.com: %v", err)
	}

	oldest, found, err := queries.FindOldestPendingSignup(ctx)
	if err != nil || !found || !oldest.Before(time.Now().Add(-47*time.Hour)) {
		t.Fatalf("oldest pending signup = %v, %v, %v, want the first account's, two days ago", oldest, found, err)
	}
	if pending, err := queries.CountPendingAccounts(ctx); err != nil || pending != 2 {
		t.Fatalf("pending accounts = %d, %v, want both", pending, err)
	}
	signups, err := queries.CountSignupsSince(ctx, time.Now().Add(-24*time.Hour))
	if err != nil || signups != 1 {
		t.Fatalf("signups in 24 hours = %d, %v, want the second account only", signups, err)
	}
}
