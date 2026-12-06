package views

import (
	"testing"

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
