package models_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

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

func TestSetUserDisplayName(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	user := createSession(t, queries, "rename", time.Now().Add(time.Hour))

	if err := queries.SetUserDisplayName(
		ctx,
		models.SetUserDisplayNameParams{ID: user.ID, DisplayName: "Marty"},
	); err != nil {
		t.Fatalf("SetUserDisplayName() error = %v", err)
	}
	row, found, err := queries.FindSessionUser(ctx, []byte("rename"))
	if err != nil || !found || row.DisplayName != "Marty" {
		t.Fatalf("session user name = %q (%v, %v), want Marty", row.DisplayName, found, err)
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
			_, removed, err := queries.RemoveAdmin(ctx, tt.email)

			if err != nil || removed != tt.wantRemoved {
				t.Fatalf("RemoveAdmin() = %v, %v, want %v, nil", removed, err, tt.wantRemoved)
			}
		})
	}
}

func TestUserPhoto(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	user := createSession(t, queries, "photo", time.Now().Add(time.Hour))
	first, second := "0123456789abcdef0123456789abcdef", "fedcba9876543210fedcba9876543210"
	size := int32(41_000)

	previous, found, err := queries.SetUserPhoto(ctx, models.ReplaceUserPhotoParams{
		PhotoID: &first, PhotoBytes: &size, UserID: user.ID,
	})
	if err != nil || !found || previous != nil {
		t.Fatalf("SetUserPhoto() = %v, %v, %v, want no previous photo", previous, found, err)
	}
	previous, _, err = queries.SetUserPhoto(ctx, models.ReplaceUserPhotoParams{
		PhotoID: &second, PhotoBytes: &size, UserID: user.ID,
	})
	if err != nil || previous == nil || *previous != first {
		t.Fatalf("SetUserPhoto() = %v, %v, want the first photo replaced", previous, err)
	}
	row, _, err := queries.FindSessionUser(ctx, []byte("photo"))
	if err != nil || row.PhotoID == nil || *row.PhotoID != second {
		t.Fatalf("session user photo = %v (%v), want the second photo", row.PhotoID, err)
	}
	if total, err := queries.SumPhotoBytes(ctx); err != nil || total != int64(size) {
		t.Fatalf("SumPhotoBytes() = %d, %v, want %d", total, err, size)
	}

	previous, found, err = queries.RemoveUserPhoto(ctx, user.ID)
	if err != nil || !found || previous == nil || *previous != second {
		t.Fatalf("RemoveUserPhoto() = %v, %v, %v, want the second photo removed", previous, found, err)
	}
	if total, err := queries.SumPhotoBytes(ctx); err != nil || total != 0 {
		t.Fatalf("SumPhotoBytes() = %d, %v, want 0 once removed", total, err)
	}
	if _, found, err := queries.RemoveUserPhoto(ctx, uuid.New()); err != nil || found {
		t.Fatalf("RemoveUserPhoto() of nobody = %v, %v, want not found", found, err)
	}
}
