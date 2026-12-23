package services

import (
	"errors"
	"fmt"
)

// ErrDatabaseUnavailable is returned when the database cannot be reached.
var ErrDatabaseUnavailable = errors.New("database unavailable")

// ErrMalformedPasswordHash is returned when a stored hash cannot be parsed.
var ErrMalformedPasswordHash = errors.New("malformed password hash")

// Registration errors, each shown to the user with its own message.
var (
	ErrInvalidDisplayName = errors.New("invalid display name")
	ErrInvalidEmail       = errors.New("invalid email")
	ErrPasswordTooShort   = errors.New("password too short")
	ErrPasswordTooLong    = errors.New("password too long")
	ErrEmailTaken         = errors.New("email already taken")
)

// ErrInvalidCredentials is returned for an unknown email or a wrong
// password
var ErrInvalidCredentials = errors.New("invalid credentials")

// ErrWrongPassword is returned when the password confirming an action on one's own account is not the account's.
var ErrWrongPassword = errors.New("wrong password")

// ErrTooManyLoginFailures is returned while an account is blocked after too
// many failed logins.
var ErrTooManyLoginFailures = errors.New("too many login failures")

// ErrInvalidSession is returned for a missing, unknown or expired session.
var ErrInvalidSession = errors.New("invalid session")

// Errors of an account that can log in but not use the app, each shown with its own message.
var (
	ErrAccountPending   = errors.New("account pending approval")
	ErrAccountRefused   = errors.New("account refused")
	ErrAccountSuspended = errors.New("account suspended")
)

// ErrAdminRequired is returned when a user who is not an admin asks for an admin action.
var ErrAdminRequired = errors.New("admin required")

// Two-factor authentication errors of the admins.
var (
	ErrTwoFactorNotEnrolled     = errors.New("two-factor authentication not enrolled")
	ErrTwoFactorRequired        = errors.New("two-factor code required")
	ErrTwoFactorAlreadyEnrolled = errors.New("two-factor authentication already enrolled")
	ErrInvalidTwoFactorCode     = errors.New("invalid two-factor code")
	ErrTooManyTwoFactorFailures = errors.New("too many wrong two-factor codes")
	ErrAdminNotFound            = errors.New("admin not found")
)

// Errors of the account management in the admin panel.
var (
	ErrAccountNotFound         = errors.New("account not found")
	ErrInvalidStatusTransition = errors.New("invalid status transition")
	ErrAdminAccountProtected   = errors.New("admin account protected")
	ErrInvalidAccountCursor    = errors.New("invalid account cursor")
	ErrInvalidAccountSearch    = errors.New("invalid account search")
)

// Errors of the use of the external services in the admin panel.
var (
	ErrUnknownUsagePeriod = errors.New("unknown usage period")
	ErrUnknownAPIService  = errors.New("unknown api service")
)

// ErrNoteTooLong is returned for a note on a country longer than allowed.
var ErrNoteTooLong = errors.New("note too long")

// Errors on the places of a user's library.
var (
	// ErrInvalidPlace is returned for a blank or too long name, an unknown category or country, or a position out of
	// range.
	ErrInvalidPlace = errors.New("invalid place")
	// ErrPlaceNotFound is returned for an unknown place, and for a place of another user.
	ErrPlaceNotFound = errors.New("place not found")
	// ErrManualHours is returned for a lookup of hours the user set by hand: a lookup never replaces them.
	ErrManualHours = errors.New("hours set by hand")
)

// Errors of the profile photos.
var (
	// ErrPhotosUnavailable is returned while R2 is not set up, or when it does not answer.
	ErrPhotosUnavailable = errors.New("photos unavailable")
	// ErrInvalidPhoto is returned for a file that is not a square JPEG of the accepted size.
	ErrInvalidPhoto = errors.New("invalid photo")
	// ErrPhotoNotFound is returned for a photo that is not the current one of the user.
	ErrPhotoNotFound = errors.New("photo not found")
	// ErrPhotoStorageFull is returned once the photos take the space allowed: unavailable for the user too.
	ErrPhotoStorageFull = fmt.Errorf("photo storage full: %w", ErrPhotosUnavailable)
)
