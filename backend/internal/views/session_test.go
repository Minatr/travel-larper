package views

import (
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/services"
)

func TestNewCurrentUser(t *testing.T) {
	user := NewCurrentUser(services.SessionUser{
		ID:          uuid.New(),
		DisplayName: "Bob",
		Email:       "bob@example.com",
		Status:      "active",
		Role:        "user",
	})
	if user.DisplayName != "Bob" || user.Email != "bob@example.com" || user.Role != "user" {
		t.Fatalf("user = %+v, want the session user's fields", user)
	}
	if user.TwoFactor != nil {
		t.Fatalf("user twoFactor = %q, want none", *user.TwoFactor)
	}
	if user.ActivatedAt != nil {
		t.Fatalf("user activatedAt = %v, want none for an account never approved", *user.ActivatedAt)
	}
	if user.Language != nil {
		t.Fatalf("user language = %q, want none until one is chosen", *user.Language)
	}
}

func TestNewCurrentUserShowsTheChosenLanguage(t *testing.T) {
	french := "fr"
	user := NewCurrentUser(services.SessionUser{ID: uuid.New(), Status: "active", Role: "user", Language: &french})

	if user.Language == nil || *user.Language != "fr" {
		t.Fatalf("user language = %v, want fr", user.Language)
	}
}

func TestNewCurrentUserShowsWhenTheAccountWasApproved(t *testing.T) {
	approved := time.Date(2026, time.November, 3, 9, 0, 0, 0, time.UTC)
	user := NewCurrentUser(services.SessionUser{ID: uuid.New(), Status: "active", Role: "user", ActivatedAt: &approved})

	if user.ActivatedAt == nil || !user.ActivatedAt.Equal(approved) {
		t.Fatalf("user activatedAt = %v, want %v", user.ActivatedAt, approved)
	}
}

func TestNewCurrentUserShowsTheTwoFactorStateOfAdminsOnly(t *testing.T) {
	admin := NewCurrentUser(services.SessionUser{
		ID:        uuid.New(),
		Email:     "admin@example.com",
		Status:    "active",
		Role:      "admin",
		TwoFactor: "verified",
	})

	if admin.TwoFactor == nil || *admin.TwoFactor != "verified" {
		t.Fatalf("admin twoFactor = %v, want verified", admin.TwoFactor)
	}
}

func TestNewCurrentUserGivesTheAddressOfThePhoto(t *testing.T) {
	photoID := "0123456789abcdef0123456789abcdef"
	user := NewCurrentUser(services.SessionUser{ID: uuid.New(), Status: "active", Role: "user", PhotoID: &photoID})

	if user.PhotoUrl == nil || *user.PhotoUrl != "/api/account/photo/"+photoID {
		t.Fatalf("user photoUrl = %v, want the route of the photo", user.PhotoUrl)
	}
}
