package middleware

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

const userHeader = "X-Session-User"

type fakeAuthenticator struct {
	session  services.Session
	err      error
	gotToken string
}

func (a *fakeAuthenticator) Authenticate(_ context.Context, token string) (services.Session, error) {
	a.gotToken = token
	return a.session, a.err
}

// newAuthRouter serves /public and /private behind RequireSession; /private
// returns the email of the session user in a header.
func newAuthRouter(authenticator Authenticator) http.Handler {
	router := chi.NewRouter()
	protected := router.With(RequireSession([]string{"/public"}, authenticator, true, discardLogger()))
	protected.Get("/public", okHandler)
	protected.Get("/private", func(w http.ResponseWriter, r *http.Request) {
		user, ok := SessionUser(r.Context())
		if !ok {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.Header().Set(userHeader, user.Email)
	})
	return router
}

func send(handler http.Handler, path, token string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodGet, path, nil)
	if token != "" {
		request.Header.Set("Cookie", "session="+token)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func TestRequireSessionLetsPublicRoutesThrough(t *testing.T) {
	authenticator := &fakeAuthenticator{err: services.ErrInvalidSession}

	recorder := send(newAuthRouter(authenticator), "/public", "")

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
}

func TestRequireSessionRefusesWithoutValidSession(t *testing.T) {
	tests := []struct {
		name       string
		token      string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{
			name:       "no cookie",
			err:        services.ErrInvalidSession,
			wantStatus: http.StatusUnauthorized,
			wantCode:   api.ErrorCodeUnauthorized,
		},
		{
			name:       "unknown or expired token",
			token:      "stale",
			err:        services.ErrInvalidSession,
			wantStatus: http.StatusUnauthorized,
			wantCode:   api.ErrorCodeUnauthorized,
		},
		{
			name:       "database failure",
			token:      "token",
			err:        errors.New("connection reset"),
			wantStatus: http.StatusInternalServerError,
			wantCode:   api.ErrorCodeInternalError,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			authenticator := &fakeAuthenticator{err: tt.err}

			recorder := send(newAuthRouter(authenticator), "/private", tt.token)

			if authenticator.gotToken != tt.token {
				t.Fatalf("authenticated token %q, want %q", authenticator.gotToken, tt.token)
			}
			if tt.wantCode == api.ErrorCodeUnauthorized &&
				!strings.Contains(recorder.Header().Get("Set-Cookie"), "Max-Age=0") {
				t.Fatalf("stale cookie not cleared: %q", recorder.Header().Get("Set-Cookie"))
			}
			assertError(t, recorder, tt.wantStatus, tt.wantCode)
		})
	}
}

func TestRequireSessionPassesTheUser(t *testing.T) {
	tests := []struct {
		name       string
		renewed    bool
		wantCookie bool
	}{
		{name: "session kept as is", renewed: false, wantCookie: false},
		{name: "session renewed", renewed: true, wantCookie: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			authenticator := &fakeAuthenticator{session: services.Session{
				Token:     "token",
				ExpiresAt: time.Now().Add(time.Hour),
				User:      services.SessionUser{ID: uuid.New(), Email: "bob@example.com", Status: "active"},
				Renewed:   tt.renewed,
			}}

			recorder := send(newAuthRouter(authenticator), "/private", "token")

			if recorder.Code != http.StatusOK || recorder.Header().Get(userHeader) != "bob@example.com" {
				t.Fatalf(
					"response = %d %q, want 200 with the session user",
					recorder.Code,
					recorder.Header().Get(userHeader),
				)
			}
			if gotCookie := recorder.Header().Get("Set-Cookie") != ""; gotCookie != tt.wantCookie {
				t.Fatalf("cookie sent = %v, want %v", gotCookie, tt.wantCookie)
			}
		})
	}
}

// newActiveAccountRouter serves /public, /me (open to any account status) and /private behind RequireSession then
// RequireActiveAccount, with a session user of the given status.
func newActiveAccountRouter(status string) http.Handler {
	authenticator := &fakeAuthenticator{session: services.Session{
		Token:     "token",
		ExpiresAt: time.Now().Add(time.Hour),
		User:      services.SessionUser{ID: uuid.New(), Email: "bob@example.com", Status: status},
	}}
	router := chi.NewRouter()
	protected := router.With(
		RequireSession([]string{"/public"}, authenticator, true, discardLogger()),
		RequireActiveAccount([]string{"/public"}, []string{"/me"}, discardLogger()),
	)
	for _, path := range []string{"/public", "/me", "/private"} {
		protected.Get(path, okHandler)
	}
	return router
}

func TestRequireActiveAccount(t *testing.T) {
	// wantStatus and wantCode are the answer of /private; /public and /me are always open.
	tests := []struct {
		status     string
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{status: services.AccountActive, wantStatus: http.StatusOK},
		{status: services.AccountPending, wantStatus: http.StatusForbidden, wantCode: api.ErrorCodeAccountPending},
		{status: services.AccountRefused, wantStatus: http.StatusForbidden, wantCode: api.ErrorCodeAccountRefused},
		{
			status:     services.AccountSuspended,
			wantStatus: http.StatusForbidden,
			wantCode:   api.ErrorCodeAccountSuspended,
		},
		{status: "unknown", wantStatus: http.StatusInternalServerError, wantCode: api.ErrorCodeInternalError},
	}

	for _, tt := range tests {
		t.Run(tt.status, func(t *testing.T) {
			router := newActiveAccountRouter(tt.status)

			for _, path := range []string{"/public", "/me"} {
				if recorder := send(router, path, "token"); recorder.Code != http.StatusOK {
					t.Fatalf("%s: status = %d, want %d", path, recorder.Code, http.StatusOK)
				}
			}
			recorder := send(router, "/private", "token")
			if tt.wantCode == "" {
				if recorder.Code != tt.wantStatus {
					t.Fatalf("/private: status = %d, want %d", recorder.Code, tt.wantStatus)
				}
				return
			}
			assertError(t, recorder, tt.wantStatus, tt.wantCode)
		})
	}
}

func TestRequireActiveAccountWithoutSessionUser(t *testing.T) {
	router := chi.NewRouter()
	router.With(RequireActiveAccount(nil, nil, discardLogger())).Get("/private", okHandler)

	recorder := send(router, "/private", "")

	assertError(t, recorder, http.StatusInternalServerError, api.ErrorCodeInternalError)
}

func TestRequireAdmin(t *testing.T) {
	tests := []struct {
		role       string
		path       string
		wantStatus int
	}{
		{role: services.RoleAdmin, path: "/admin", wantStatus: http.StatusOK},
		{role: services.RoleAdmin, path: "/admin/users", wantStatus: http.StatusOK},
		{role: services.RoleAdmin, path: "/private", wantStatus: http.StatusOK},
		{role: services.RoleUser, path: "/admin", wantStatus: http.StatusForbidden},
		{role: services.RoleUser, path: "/admin/users", wantStatus: http.StatusForbidden},
		{role: services.RoleUser, path: "/administrator", wantStatus: http.StatusOK},
		{role: services.RoleUser, path: "/private", wantStatus: http.StatusOK},
	}

	for _, tt := range tests {
		t.Run(tt.role+" "+tt.path, func(t *testing.T) {
			authenticator := &fakeAuthenticator{session: services.Session{
				Token:     "token",
				ExpiresAt: time.Now().Add(time.Hour),
				User:      services.SessionUser{ID: uuid.New(), Email: "bob@example.com", Role: tt.role},
			}}
			router := chi.NewRouter()
			protected := router.With(
				RequireSession(nil, authenticator, true, discardLogger()),
				RequireAdmin("/admin", discardLogger()),
			)
			for _, path := range []string{"/admin", "/admin/users", "/administrator", "/private"} {
				protected.Get(path, okHandler)
			}

			recorder := send(router, tt.path, "token")

			if tt.wantStatus == http.StatusForbidden {
				assertError(t, recorder, tt.wantStatus, api.ErrorCodeAdminRequired)
				return
			}
			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
		})
	}
}

func TestRequireAdminWithoutSessionUser(t *testing.T) {
	router := chi.NewRouter()
	router.With(RequireAdmin("/admin", discardLogger())).Get("/admin/users", okHandler)

	recorder := send(router, "/admin/users", "")

	assertError(t, recorder, http.StatusInternalServerError, api.ErrorCodeInternalError)
}
