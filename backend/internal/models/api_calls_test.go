package models_test

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

func TestCreateAPICall(t *testing.T) {
	pool := newMigratedPool(t)
	queries := models.New(pool)
	ctx := context.Background()
	bob, err := queries.CreateUser(ctx, models.CreateUserParams{Email: "bob@example.com", PasswordHash: "hash"})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	kind, status, duration := "timeout", int32(504), int32(5000)

	timeout := models.CreateAPICallParams{
		Service:    "wikivoyage",
		UserID:     &bob.ID,
		Outcome:    "error",
		ErrorKind:  &kind,
		HttpStatus: &status,
		DurationMs: &duration,
	}
	if err := queries.CreateAPICall(ctx, timeout); err != nil {
		t.Fatalf("record call: %v", err)
	}
	cacheHit := models.CreateAPICallParams{Service: "wikivoyage", Outcome: "cache_hit"}
	if err := queries.CreateAPICall(ctx, cacheHit); err != nil {
		t.Fatalf("record a visitor's cache hit: %v", err)
	}

	var count int
	const bobTimeouts = "SELECT count(*) FROM api_calls WHERE user_id = $1 AND error_kind = 'timeout'"
	if err := pool.QueryRow(ctx, bobTimeouts, bob.ID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("Bob's timeouts = %d, %v; want 1", count, err)
	}

	// The account goes, its calls stay, counted as no one's.
	if _, err := pool.Exec(ctx, "DELETE FROM users WHERE id = $1", bob.ID); err != nil {
		t.Fatalf("delete user: %v", err)
	}
	var orphans int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM api_calls WHERE user_id IS NULL").Scan(&orphans); err != nil ||
		orphans != 2 {
		t.Fatalf("calls without a user = %d, %v; want 2", orphans, err)
	}
}

func TestCreateAPICallRefusesUnknownOutcomes(t *testing.T) {
	queries := newQueries(t)
	stranger := uuid.New()

	for _, params := range []models.CreateAPICallParams{
		{Service: "wikivoyage", Outcome: "maybe"},
		{Service: "wikivoyage", Outcome: "error", ErrorKind: ptr("gremlins")},
		// A user that does not exist: the reference is checked.
		{Service: "wikivoyage", Outcome: "ok", UserID: &stranger},
	} {
		if err := queries.CreateAPICall(context.Background(), params); err == nil {
			t.Errorf("CreateAPICall(%+v) = nil, want the database to refuse it", params)
		}
	}
}

func ptr[T any](value T) *T {
	return &value
}
