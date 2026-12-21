package models_test

import (
	"context"
	"testing"
	"time"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

func TestSetUserLanguage(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	user := createSession(t, queries, "language", time.Now().Add(time.Hour))
	french := "fr"

	if err := queries.SetUserLanguage(ctx, models.SetUserLanguageParams{ID: user.ID, Language: &french}); err != nil {
		t.Fatalf("SetUserLanguage() error = %v", err)
	}
	row, found, err := queries.FindSessionUser(ctx, []byte("language"))
	if err != nil || !found || row.Language == nil || *row.Language != "fr" {
		t.Fatalf("session user language = %v (%v, %v), want fr", row.Language, found, err)
	}

	german := "de"
	if err := queries.SetUserLanguage(ctx, models.SetUserLanguageParams{ID: user.ID, Language: &german}); err == nil {
		t.Fatal("SetUserLanguage() accepted a language the interface does not speak")
	}
}

func TestReplacePasswordKeepsOnlyTheCurrentSession(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	user := createSession(t, queries, "kept", time.Now().Add(time.Hour))
	if _, err := queries.CreateSession(
		ctx,
		models.CreateSessionParams{UserID: user.ID, TokenHash: []byte("other"), ExpiresAt: time.Now().Add(time.Hour)},
	); err != nil {
		t.Fatalf("create session: %v", err)
	}
	createSession(t, queries, "stranger", time.Now().Add(time.Hour))
	kept, _, err := queries.FindSessionUser(ctx, []byte("kept"))
	if err != nil {
		t.Fatalf("find session: %v", err)
	}

	if err := queries.ReplacePassword(ctx, models.ReplacePasswordParams{
		PasswordHash: "new hash", UserID: user.ID, KeptSessionID: kept.SessionID,
	}); err != nil {
		t.Fatalf("ReplacePassword() error = %v", err)
	}

	stored, err := queries.GetUserByID(ctx, user.ID)
	if err != nil || stored.PasswordHash != "new hash" {
		t.Fatalf("password hash = %q (%v), want the new one", stored.PasswordHash, err)
	}
	for token, wantFound := range map[string]bool{"kept": true, "other": false, "stranger": true} {
		if _, found, err := queries.FindSessionUser(ctx, []byte(token)); err != nil || found != wantFound {
			t.Fatalf("session %s found = %v (%v), want %v", token, found, err, wantFound)
		}
	}
}

func TestDeleteOwnAccount(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	admin, err := queries.CreateAdmin(ctx, models.CreateAdminParams{Email: "admin@example.com", PasswordHash: "hash"})
	if err != nil {
		t.Fatalf("create admin: %v", err)
	}

	tests := []struct {
		name        string
		status      string // the account stays pending when empty
		wantDeleted bool
	}{
		{name: "pending account", wantDeleted: true},
		{name: "active account", status: "active", wantDeleted: true},
		{name: "refused account", status: "refused", wantDeleted: false},
		{name: "suspended account", status: "suspended", wantDeleted: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			user := createSession(t, queries, tt.name, time.Now().Add(time.Hour))
			if tt.status != "" {
				if _, _, err := queries.ApplyAccountStatus(ctx, models.ChangeAccountStatusParams{
					AccountID: user.ID, FromStatus: "pending", ToStatus: tt.status,
				}); err != nil {
					t.Fatalf("set status: %v", err)
				}
			}

			deleted, err := queries.DeleteOwnAccount(ctx, user.ID)

			if err != nil || (deleted == 1) != tt.wantDeleted {
				t.Fatalf("DeleteOwnAccount() = %d, %v, want deleted %v", deleted, err, tt.wantDeleted)
			}
			_, found, err := queries.FindSessionUser(ctx, []byte(tt.name))
			if err != nil || found == tt.wantDeleted {
				t.Fatalf("session found = %v (%v), want it gone with the account only", found, err)
			}
		})
	}

	t.Run("admin account", func(t *testing.T) {
		if deleted, err := queries.DeleteOwnAccount(ctx, admin.ID); err != nil || deleted != 0 {
			t.Fatalf("DeleteOwnAccount() = %d, %v, want the admin kept", deleted, err)
		}
	})
}

func TestRemoveAdmin(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	admin := models.CreateAdminParams{Email: "admin@example.com", PasswordHash: "hash"}
	if _, err := queries.CreateAdmin(ctx, admin); err != nil {
		t.Fatalf("create admin: %v", err)
	}
	user := createSession(t, queries, "user", time.Now().Add(time.Hour))

	tests := []struct {
		name        string
		email       string
		wantRemoved bool
	}{
		{name: "a user is not an admin", email: user.Email, wantRemoved: false},
		{name: "unknown email", email: "nobody@example.com", wantRemoved: false},
		{name: "admin, whatever the case", email: "Admin@Example.com", wantRemoved: true},
		{name: "already removed", email: "admin@example.com", wantRemoved: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			removed, err := queries.RemoveAdmin(ctx, tt.email)

			if err != nil || removed != tt.wantRemoved {
				t.Fatalf("RemoveAdmin() = %v, %v, want %v, nil", removed, err, tt.wantRemoved)
			}
		})
	}
}
