package middleware

import (
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/httprate"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

// RateLimit answers 429 once a client IP exceeds requestsPerMinute.
func RateLimit(requestsPerMinute int, logger *slog.Logger) func(http.Handler) http.Handler {
	return limitByIP(requestsPerMinute, time.Minute, logger)
}

// RouteRateLimit adds a per-IP limit to the route matching routePattern only.
func RouteRateLimit(
	routePattern string,
	requests int,
	window time.Duration,
	logger *slog.Logger,
) func(http.Handler) http.Handler {
	limit := limitByIP(requests, window, logger)
	return func(next http.Handler) http.Handler {
		limited := limit(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if chi.RouteContext(r.Context()).RoutePattern() == routePattern {
				limited.ServeHTTP(w, r)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// UserRateLimit adds a per-account limit to the routes matching routePatterns, shared by them: past requests within
// window, they answer 429. Set after RequireSession, which tells the account; a request without one is left to it.
func UserRateLimit(
	routePatterns []string,
	requests int,
	window time.Duration,
	logger *slog.Logger,
) func(http.Handler) http.Handler {
	limit := httprate.LimitBy(requests, window, accountKey,
		httprate.WithLimitHandler(func(w http.ResponseWriter, _ *http.Request) {
			views.WriteError(w, logger, api.ErrorCodeRateLimited)
		}),
	)
	return func(next http.Handler) http.Handler {
		limited := limit(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			_, hasUser := SessionUser(r.Context())
			if hasUser && slices.Contains(routePatterns, chi.RouteContext(r.Context()).RoutePattern()) {
				limited.ServeHTTP(w, r)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// errNoSessionUser cannot happen: UserRateLimit only limits the requests that have an account.
var errNoSessionUser = errors.New("no session user to rate limit")

func accountKey(r *http.Request) (string, error) {
	user, ok := SessionUser(r.Context())
	if !ok {
		return "", errNoSessionUser
	}
	return user.ID.String(), nil
}

func limitByIP(requests int, window time.Duration, logger *slog.Logger) func(http.Handler) http.Handler {
	return httprate.LimitBy(requests, window, clientIPKey,
		httprate.WithLimitHandler(func(w http.ResponseWriter, _ *http.Request) {
			views.WriteError(w, logger, api.ErrorCodeRateLimited)
		}),
	)
}

func clientIPKey(r *http.Request) (string, error) {
	return httprate.CanonicalizeIP(chimiddleware.GetClientIP(r.Context())), nil
}
