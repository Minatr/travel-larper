package views

import (
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
)

// SessionCookieName matches the cookieAuth security scheme of openapi.yaml.
const SessionCookieName = "session"

// SetSessionCookie sends the session token. HttpOnly keeps it out of reach
// of scripts; SameSite=Lax stops other sites from sending it with their
// POST requests (CSRF). Secure is off in local dev, which runs over HTTP
// (a phone on the local network would drop a Secure cookie).
func SetSessionCookie(w http.ResponseWriter, token string, expiresAt time.Time, secure bool) {
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure is set from the environment, see above.
		Name:     SessionCookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int(time.Until(expiresAt).Seconds()),
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})
}

// ClearSessionCookie tells the browser to delete the session cookie.
func ClearSessionCookie(w http.ResponseWriter, secure bool) {
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure is set from the environment, see SetSessionCookie.
		Name:     SessionCookieName,
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})
}

// NewCurrentUser builds the public view of the logged-in user.
// twoFactor is empty for a user who is not an admin, and then left out.
func NewCurrentUser(id uuid.UUID, email, status, role, twoFactor string) api.CurrentUser {
	user := api.CurrentUser{
		Id:     id,
		Email:  email,
		Status: api.CurrentUserStatus(status),
		Role:   api.CurrentUserRole(role),
	}
	if twoFactor != "" {
		state := api.CurrentUserTwoFactor(twoFactor)
		user.TwoFactor = &state
	}
	return user
}

// NewTwoFactorEnrollment builds the answer of an enrollment: the only time the secret leaves the server.
func NewTwoFactorEnrollment(secret, uri, qrCode string) api.TwoFactorEnrollment {
	return api.TwoFactorEnrollment{Secret: secret, OtpauthUri: uri, QrCode: qrCode}
}
