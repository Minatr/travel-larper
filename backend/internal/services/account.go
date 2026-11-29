package services

import "fmt"

// Account statuses, as stored in users.status.
const (
	AccountPending   = "pending"
	AccountActive    = "active"
	AccountRefused   = "refused"
	AccountSuspended = "suspended"
)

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
