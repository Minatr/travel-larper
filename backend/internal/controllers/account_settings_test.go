package controllers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

type fakeAccountSettings struct {
	err      error
	language string
	name     string
	user     services.SessionUser
	current  string
	next     string
	password string
}

func (f *fakeAccountSettings) SetLanguage(_ context.Context, _ uuid.UUID, language string) error {
	f.language = language
	return f.err
}

func (f *fakeAccountSettings) Rename(_ context.Context, _ uuid.UUID, name string) (string, error) {
	f.name = name
	if f.err != nil {
		return "", f.err
	}
	return strings.TrimSpace(name), nil
}

func (f *fakeAccountSettings) ChangePassword(_ context.Context, user services.SessionUser, current, next string) error {
	f.user, f.current, f.next = user, current, next
	return f.err
}

func (f *fakeAccountSettings) DeleteAccount(_ context.Context, user services.SessionUser, password string) error {
	f.user, f.password = user, password
	return f.err
}

// serveAsSessionUser sends the request through RequireSession, which puts testSessionUser in its context.
func serveAsSessionUser(
	settings AccountSettings,
	method, path, body string,
	handler func(*AccountSettingsController) http.HandlerFunc,
) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewAccountSettingsController(settings, true, logger)
	router := chi.NewRouter()
	router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger)).
		Method(method, path, handler(controller))
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func updatePreferences(c *AccountSettingsController) http.HandlerFunc { return c.UpdatePreferences }

func changePassword(c *AccountSettingsController) http.HandlerFunc { return c.ChangePassword }

func deleteAccount(c *AccountSettingsController) http.HandlerFunc { return c.DeleteAccount }

func TestAccountSettingsControllerUpdatePreferences(t *testing.T) {
	tests := []struct {
		name         string
		body         string
		err          error
		wantStatus   int
		wantCode     api.ErrorCode
		wantLanguage string
	}{
		{name: "language saved", body: `{"language":"fr"}`, wantStatus: http.StatusOK, wantLanguage: "fr"},
		{name: "nothing to change", body: `{}`, wantStatus: http.StatusOK},
		{
			name:       "unknown language",
			body:       `{"language":"de"}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			name:       "unknown field",
			body:       `{"theme":"dark"}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			name:       "unexpected error",
			body:       `{"language":"en"}`,
			err:        errors.New("connection reset"),
			wantStatus: http.StatusInternalServerError,
			wantCode:   api.ErrorCodeInternalError,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			settings := &fakeAccountSettings{err: tt.err}

			recorder := serveAsSessionUser(
				settings, http.MethodPatch, "/api/account/preferences", tt.body, updatePreferences,
			)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			if tt.wantCode != "" {
				assertErrorBody(t, recorder, tt.wantCode)
				return
			}
			if settings.language != tt.wantLanguage {
				t.Fatalf("saved language = %q, want %q", settings.language, tt.wantLanguage)
			}
			var user api.CurrentUser
			if err := json.NewDecoder(recorder.Body).Decode(&user); err != nil {
				t.Fatalf("decode body: %v", err)
			}
			gotLanguage := ""
			if user.Language != nil {
				gotLanguage = string(*user.Language)
			}
			if user.Id != testSessionUser.ID || gotLanguage != tt.wantLanguage {
				t.Fatalf("user = %+v, want the session user with the language %q", user, tt.wantLanguage)
			}
		})
	}
}

func TestAccountSettingsControllerRename(t *testing.T) {
	tests := []struct {
		name       string
		body       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{name: "name saved", body: `{"displayName":" Marty "}`, wantStatus: http.StatusOK},
		{
			name:       "name refused",
			body:       `{"displayName":"M","language":"fr"}`,
			err:        services.ErrInvalidDisplayName,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidDisplayName,
		},
		{
			name:       "unexpected error",
			body:       `{"displayName":"Marty"}`,
			err:        errors.New("connection reset"),
			wantStatus: http.StatusInternalServerError,
			wantCode:   api.ErrorCodeInternalError,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			settings := &fakeAccountSettings{err: tt.err}

			recorder := serveAsSessionUser(
				settings, http.MethodPatch, "/api/account/preferences", tt.body, updatePreferences,
			)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			if tt.wantCode != "" {
				assertErrorBody(t, recorder, tt.wantCode)
				// A refused name saves nothing, the language sent with it either.
				if settings.language != "" {
					t.Fatalf("saved language = %q, want none", settings.language)
				}
				return
			}
			var user api.CurrentUser
			if err := json.NewDecoder(recorder.Body).Decode(&user); err != nil {
				t.Fatalf("decode body: %v", err)
			}
			if user.DisplayName != "Marty" {
				t.Fatalf("user name = %q, want the name as saved", user.DisplayName)
			}
		})
	}
}

// settingsErrors are the answers of the service shared by the password change and the deletion.
var settingsErrors = []struct {
	name       string
	err        error
	wantStatus int
	wantCode   api.ErrorCode
}{
	{"wrong password", services.ErrWrongPassword, http.StatusBadRequest, api.ErrorCodeWrongPassword},
	{"too many failures", services.ErrTooManyLoginFailures, http.StatusTooManyRequests, api.ErrorCodeRateLimited},
	{"account gone", services.ErrInvalidSession, http.StatusUnauthorized, api.ErrorCodeUnauthorized},
	{"unexpected error", errors.New("connection reset"), http.StatusInternalServerError, api.ErrorCodeInternalError},
}

func TestAccountSettingsControllerChangePassword(t *testing.T) {
	const validBody = `{"currentPassword":"12345678","newPassword":"new password"}`
	tests := []struct {
		name       string
		body       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{name: "changed", body: validBody, wantStatus: http.StatusNoContent},
		{
			name:       "new password too short",
			body:       validBody,
			err:        services.ErrPasswordTooShort,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodePasswordTooShort,
		},
		{
			name:       "new password missing",
			body:       `{"currentPassword":"12345678"}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
	}
	for _, e := range settingsErrors {
		tests = append(tests, struct {
			name       string
			body       string
			err        error
			wantStatus int
			wantCode   api.ErrorCode
		}{e.name, validBody, e.err, e.wantStatus, e.wantCode})
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			settings := &fakeAccountSettings{err: tt.err}

			recorder := serveAsSessionUser(settings, http.MethodPut, "/api/account/password", tt.body, changePassword)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			if tt.wantCode != "" {
				assertErrorBody(t, recorder, tt.wantCode)
				return
			}
			if settings.user.SessionID != testSessionUser.SessionID || settings.current != "12345678" ||
				settings.next != "new password" {
				t.Fatalf("service received %+v, want the session user and both passwords", settings)
			}
			if recorder.Header().Get("Set-Cookie") != "" {
				t.Fatal("the session cookie changed: this session stays open")
			}
		})
	}
}

func TestAccountSettingsControllerDeleteAccount(t *testing.T) {
	const validBody = `{"password":"12345678"}`
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{name: "deleted", wantStatus: http.StatusNoContent},
		{"admin account", services.ErrAdminAccountProtected, http.StatusForbidden, api.ErrorCodeAdminAccountProtected},
		{"refused account", services.ErrAccountRefused, http.StatusForbidden, api.ErrorCodeAccountRefused},
		{"suspended account", services.ErrAccountSuspended, http.StatusForbidden, api.ErrorCodeAccountSuspended},
		{
			"status changed meanwhile",
			services.ErrInvalidStatusTransition,
			http.StatusConflict,
			api.ErrorCodeInvalidStatusTransition,
		},
	}
	for _, e := range settingsErrors {
		tests = append(tests, struct {
			name       string
			err        error
			wantStatus int
			wantCode   api.ErrorCode
		}{e.name, e.err, e.wantStatus, e.wantCode})
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			settings := &fakeAccountSettings{err: tt.err}

			recorder := serveAsSessionUser(settings, http.MethodDelete, "/api/account", validBody, deleteAccount)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			if tt.wantCode != "" {
				assertErrorBody(t, recorder, tt.wantCode)
				return
			}
			if settings.password != "12345678" || settings.user.ID != testSessionUser.ID {
				t.Fatalf("service received %+v, want the session user and the password", settings)
			}
			if !strings.Contains(recorder.Header().Get("Set-Cookie"), "Max-Age=0") {
				t.Fatal("cookie not cleared")
			}
		})
	}
}

func TestAccountSettingsControllerRefusesAMissingPassword(t *testing.T) {
	recorder := serveAsSessionUser(&fakeAccountSettings{}, http.MethodDelete, "/api/account", `{}`, deleteAccount)

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadRequest)
	}
	assertErrorBody(t, recorder, api.ErrorCodeInvalidBody)
}
