package services

import "fmt"

// Account statuses, as stored in users.status.
const (
	AccountPending   = "pending"
	AccountActive    = "active"
	AccountRefused   = "refused"
	AccountSuspended = "suspended"
)

// Account roles, as stored in users.role. An admin uses the app like a user and can also open the admin panel.
const (
	RoleUser  = "user"
	RoleAdmin = "admin"
)

// CheckAdmin returns ErrAdminRequired unless the role is admin.
func CheckAdmin(role string) error {
	if role != RoleAdmin {
		return ErrAdminRequired
	}
	return nil
}

// CheckAccountActive returns nil when an account with this status may use the app, else the reason.
func CheckAccountActive(status string) error {
	switch status {
	case AccountActive:
		return nil
	case AccountPending:
		return ErrAccountPending
	case AccountRefused:
		return ErrAccountRefused
	case AccountSuspended:
		return ErrAccountSuspended
	default:
		return fmt.Errorf("unknown account status %q", status)
	}
}
