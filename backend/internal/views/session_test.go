package views

import (
	"testing"

	"github.com/google/uuid"
)

func TestNewCurrentUserShowsTheTwoFactorStateOfAdminsOnly(t *testing.T) {
	user := NewCurrentUser(uuid.New(), "bob@example.com", "active", "user", "")
	admin := NewCurrentUser(uuid.New(), "admin@example.com", "active", "admin", "verified")

	if user.TwoFactor != nil {
		t.Fatalf("user twoFactor = %q, want none", *user.TwoFactor)
	}
	if admin.TwoFactor == nil || *admin.TwoFactor != "verified" {
		t.Fatalf("admin twoFactor = %v, want verified", admin.TwoFactor)
	}
}
