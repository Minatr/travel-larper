package controllers

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

type fakeTwoFactorManager struct {
	err     error
	gotCode string
}

func (m *fakeTwoFactorManager) Verify(_ context.Context, _ services.SessionUser, code string) error {
	m.gotCode = code
	return m.err
}

// verifyCode sends a code through RequireSession, as the router does.
func verifyCode(manager *fakeTwoFactorManager, body string) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewTwoFactorController(manager, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Post("/verify", controller.VerifyTwoFactorCode)
	request := httptest.NewRequest(http.MethodPost, "/verify", strings.NewReader(body))
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestTwoFactorControllerErrors(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{name: "not an admin", err: services.ErrAdminRequired, wantStatus: 403, wantCode: api.ErrorCodeAdminRequired},
		{
			name:       "not enrolled",
			err:        services.ErrTwoFactorNotEnrolled,
			wantStatus: http.StatusForbidden,
			wantCode:   api.ErrorCodeTwoFactorNotEnrolled,
		},
		{
			name:       "wrong code",
			err:        services.ErrInvalidTwoFactorCode,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidTwoFactorCode,
		},
		{
			name:       "too many wrong codes",
			err:        services.ErrTooManyTwoFactorFailures,
			wantStatus: http.StatusTooManyRequests,
			wantCode:   api.ErrorCodeRateLimited,
		},
		{
			name:       "database failure",
			err:        errors.New("connection reset"),
			wantStatus: http.StatusInternalServerError,
			wantCode:   api.ErrorCodeInternalError,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := verifyCode(&fakeTwoFactorManager{err: tt.err}, `{"code":"123456"}`)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			assertErrorBody(t, recorder, tt.wantCode)
		})
	}
}

func TestTwoFactorControllerChecksACode(t *testing.T) {
	manager := &fakeTwoFactorManager{}

	recorder := verifyCode(manager, `{"code":"123456"}`)

	if recorder.Code != http.StatusNoContent || manager.gotCode != "123456" {
		t.Fatalf("status, code = %d, %q, want %d, 123456", recorder.Code, manager.gotCode, http.StatusNoContent)
	}
}

func TestTwoFactorControllerRejectsAnInvalidBody(t *testing.T) {
	recorder := verifyCode(&fakeTwoFactorManager{}, `{"code":123456}`)

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadRequest)
	}
	assertErrorBody(t, recorder, api.ErrorCodeInvalidBody)
}
