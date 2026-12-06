package models_test

import (
	"context"
	"testing"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

func TestCountryNotes(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	bob, err := queries.CreateUser(ctx, models.CreateUserParams{Email: "bob@example.com", PasswordHash: "hash"})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	alice, err := queries.CreateUser(ctx, models.CreateUserParams{Email: "alice@example.com", PasswordHash: "hash"})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}

	if _, found, err := queries.FindCountryNote(ctx, bob.ID, "FR"); err != nil || found {
		t.Fatalf("FindCountryNote() before any note = %v, %v; want not found", found, err)
	}

	first, err := queries.UpsertCountryNote(
		ctx,
		models.UpsertCountryNoteParams{UserID: bob.ID, CountryCode: "FR", Note: "Navigo : 30 €"},
	)
	if err != nil {
		t.Fatalf("create note: %v", err)
	}
	second, err := queries.UpsertCountryNote(
		ctx,
		models.UpsertCountryNoteParams{UserID: bob.ID, CountryCode: "FR", Note: "TGV : réserver tôt"},
	)
	if err != nil {
		t.Fatalf("update note: %v", err)
	}
	if second.UpdatedAt.Before(first.UpdatedAt) {
		t.Fatalf("updated_at went back: %v, then %v", first.UpdatedAt, second.UpdatedAt)
	}

	note, found, err := queries.FindCountryNote(ctx, bob.ID, "FR")
	if err != nil || !found || note.Note != "TGV : réserver tôt" {
		t.Fatalf("FindCountryNote() = %+v, %v, %v; want the updated note", note, found, err)
	}
	if _, found, err := queries.FindCountryNote(ctx, alice.ID, "FR"); err != nil || found {
		t.Fatalf("FindCountryNote() for another user = %v, %v; want not found: a note is private", found, err)
	}

	if err := queries.DeleteCountryNote(
		ctx,
		models.DeleteCountryNoteParams{UserID: bob.ID, CountryCode: "FR"},
	); err != nil {
		t.Fatalf("delete note: %v", err)
	}
	if _, found, err := queries.FindCountryNote(ctx, bob.ID, "FR"); err != nil || found {
		t.Fatalf("FindCountryNote() after deletion = %v, %v; want not found", found, err)
	}
}
