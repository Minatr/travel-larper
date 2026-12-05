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
	for _, email := range []string{"old@example.com", "pending@example.com", "new@example.com"} {
		if _, err := queries.CreateUser(ctx, models.CreateUserParams{Email: email, PasswordHash: "hash"}); err != nil {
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
	active := "active"

	tests := []struct {
		name       string
		params     models.ListAccountsParams
		wantEmails []string
	}{
		{
			name:       "pending first, then the newest",
			params:     models.ListAccountsParams{RowLimit: 10},
			wantEmails: []string{"pending@example.com", "new@example.com", "old@example.com"},
		},
		{
			name:       "filtered by status",
			params:     models.ListAccountsParams{Status: &active, RowLimit: 10},
			wantEmails: []string{"new@example.com", "old@example.com"},
		},
		{
			name: "after the pending accounts",
			params: models.ListAccountsParams{
				RowLimit:       10,
				HasCursor:      true,
				AfterPending:   true,
				AfterCreatedAt: pending.CreatedAt,
				AfterID:        pending.ID,
			},
			wantEmails: []string{"new@example.com", "old@example.com"},
		},
		{
			name: "after an active account",
			params: models.ListAccountsParams{
				RowLimit:       10,
				HasCursor:      true,
				AfterCreatedAt: newest.CreatedAt,
				AfterID:        newest.ID,
			},
			wantEmails: []string{"old@example.com"},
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
			if _, found, err := queries.FindSessionUser(ctx, []byte("token")); err != nil || found != tt.wantSession {
				t.Fatalf("session found = %v, %v, want %v", found, err, tt.wantSession)
			}
		})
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
