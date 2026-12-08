package middleware

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

type sessionUserKey struct{}

// Authenticator returns the session of a token.
type Authenticator interface {
	Authenticate(ctx context.Context, token string) (services.Session, error)
}

// RequireSession answers 401 on every route except publicRoutes when the
// request has no valid session. Protected by default: a route forgotten in
// publicRoutes is closed rather than open. On a public route, a session cookie,
// when there is one, only tells who asks: it is read but never refused.
func RequireSession(
	publicRoutes []string,
	authenticator Authenticator,
	secureCookies bool,
	logger *slog.Logger,
) func(http.Handler) http.Handler {
	public := routeSet(publicRoutes)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if public[chi.RouteContext(r.Context()).RoutePattern()] {
				next.ServeHTTP(w, withOptionalSession(w, r, authenticator, secureCookies, logger))
				return
			}
			session, err := authenticator.Authenticate(r.Context(), SessionToken(r))
			if errors.Is(err, services.ErrInvalidSession) {
				views.ClearSessionCookie(w, secureCookies)
				views.WriteError(w, logger, api.ErrorCodeUnauthorized)
				return
			}
			if err != nil {
				logger.Error("authenticate request", "error", err)
				views.WriteError(w, logger, api.ErrorCodeInternalError)
				return
			}
			if session.Renewed {
				views.SetSessionCookie(w, session.Token, session.ExpiresAt, secureCookies)
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), sessionUserKey{}, session.User)))
		})
	}
}

// withOptionalSession puts the session user in the request's context when its cookie is valid, so that a public route
// can count what a logged-in user does (api_calls). Anything else, a missing, expired or unknown cookie or a database
// down, leaves a visitor: the answer is the same for everyone, and the stale cookie is left alone.
func withOptionalSession(
	w http.ResponseWriter,
	r *http.Request,
	authenticator Authenticator,
	secureCookies bool,
	logger *slog.Logger,
) *http.Request {
	token := SessionToken(r)
	if token == "" {
		return r
	}
	session, err := authenticator.Authenticate(r.Context(), token)
	if err != nil {
		if !errors.Is(err, services.ErrInvalidSession) {
			logger.Warn("authenticate request on a public route, served as a visitor", "error", err)
		}
		return r
	}
	if session.Renewed {
		views.SetSessionCookie(w, session.Token, session.ExpiresAt, secureCookies)
	}
	return r.WithContext(context.WithValue(r.Context(), sessionUserKey{}, session.User))
}

// RequireActiveAccount answers 403 when the account of the session user is not active, on every route except
// publicRoutes and anyStatusRoutes. It runs after RequireSession, which puts the user in the context.
func RequireActiveAccount(
	publicRoutes, anyStatusRoutes []string,
	logger *slog.Logger,
) func(http.Handler) http.Handler {
	exempt := routeSet(publicRoutes, anyStatusRoutes)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if exempt[chi.RouteContext(r.Context()).RoutePattern()] {
				next.ServeHTTP(w, r)
				return
			}
			user, ok := SessionUser(r.Context())
			if !ok {
				logger.Error("no session user: RequireSession must run before RequireActiveAccount")
				views.WriteError(w, logger, api.ErrorCodeInternalError)
				return
			}
			if err := services.CheckAccountActive(user.Status); err != nil {
				writeAccountError(w, logger, err)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RequireAdmin answers 403 on every admin route (see IsAdminRoute) unless the session user is an admin who entered a
// two-factor code recently, so a new admin route is protected without being listed anywhere. It runs after
// RequireSession.
func RequireAdmin(adminPrefix string, logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !IsAdminRoute(chi.RouteContext(r.Context()).RoutePattern(), adminPrefix) {
				next.ServeHTTP(w, r)
				return
			}
			user, ok := SessionUser(r.Context())
			if !ok {
				logger.Error("no session user: RequireSession must run before RequireAdmin")
				views.WriteError(w, logger, api.ErrorCodeInternalError)
				return
			}
			if err := services.CheckAdminAccess(user); err != nil {
				writeAdminAccessError(w, logger, err)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// IsAdminRoute tells whether route is adminPrefix itself or below it: /api/admin and /api/admin/users are, while
// /api/administrator is not.
func IsAdminRoute(route, adminPrefix string) bool {
	return route == adminPrefix || strings.HasPrefix(route, adminPrefix+"/")
}

func writeAdminAccessError(w http.ResponseWriter, logger *slog.Logger, err error) {
	switch {
	case errors.Is(err, services.ErrAdminRequired):
		views.WriteError(w, logger, api.ErrorCodeAdminRequired)
	case errors.Is(err, services.ErrTwoFactorNotEnrolled):
		views.WriteError(w, logger, api.ErrorCodeTwoFactorNotEnrolled)
	default:
		views.WriteError(w, logger, api.ErrorCodeTwoFactorRequired)
	}
}

func writeAccountError(w http.ResponseWriter, logger *slog.Logger, err error) {
	switch {
	case errors.Is(err, services.ErrAccountPending):
		views.WriteError(w, logger, api.ErrorCodeAccountPending)
	case errors.Is(err, services.ErrAccountRefused):
		views.WriteError(w, logger, api.ErrorCodeAccountRefused)
	case errors.Is(err, services.ErrAccountSuspended):
		views.WriteError(w, logger, api.ErrorCodeAccountSuspended)
	default:
		logger.Error("check account status", "error", err)
		views.WriteError(w, logger, api.ErrorCodeInternalError)
	}
}

func routeSet(routeLists ...[]string) map[string]bool {
	set := make(map[string]bool)
	for _, routes := range routeLists {
		for _, route := range routes {
			set[route] = true
		}
	}
	return set
}

// SessionUser returns the user that RequireSession authenticated.
func SessionUser(ctx context.Context) (services.SessionUser, bool) {
	user, ok := ctx.Value(sessionUserKey{}).(services.SessionUser)
	return user, ok
}

// SessionToken returns the token of the session cookie, empty when there is none.
func SessionToken(r *http.Request) string {
	cookie, err := r.Cookie(views.SessionCookieName)
	if err != nil {
		return ""
	}
	return cookie.Value
}
