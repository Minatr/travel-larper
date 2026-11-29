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

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

type fakeTwoFactorManager struct {
	err     error
	gotCode string
}

func (m *fakeTwoFactorManager) StartEnrollment(
	context.Context,
	services.SessionUser,
) (services.TwoFactorEnrollment, error) {
	return services.TwoFactorEnrollment{
		Secret: "SECRET",
		URI:    "otpauth://totp/x",
		QRCode: "data:image/png;base64,x",
	}, m.err
}

func (m *fakeTwoFactorManager) ConfirmEnrollment(_ context.Context, _ services.SessionUser, code string) error {
	m.gotCode = code
	return m.err
}

func (m *fakeTwoFactorManager) Verify(_ context.Context, _ services.SessionUser, code string) error {
	m.gotCode = code
	return m.err
}

// sendTwoFactor serves one request through RequireSession, as the router does.
func sendTwoFactor(manager *fakeTwoFactorManager, method, path, body string) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewTwoFactorController(manager, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Post("/enrollment", controller.StartTwoFactorEnrollment)
	protected.Post("/enrollment/confirm", controller.ConfirmTwoFactorEnrollment)
	protected.Post("/verify", controller.VerifyTwoFactorCode)
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestTwoFactorControllerStartEnrollment(t *testing.T) {
	recorder := sendTwoFactor(&fakeTwoFactorManager{}, http.MethodPost, "/enrollment", "")

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	var body api.TwoFactorEnrollment
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	if body.Secret != "SECRET" || body.OtpauthUri == "" || body.QrCode == "" {
		t.Fatalf("body = %+v, want the secret, the URI and the QR code", body)
	}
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
			name:       "already enrolled",
			err:        services.ErrTwoFactorAlreadyEnrolled,
			wantStatus: http.StatusConflict,
			wantCode:   api.ErrorCodeTwoFactorAlreadyEnrolled,
		},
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
		for _, path := range []string{"/enrollment", "/enrollment/confirm", "/verify"} {
			t.Run(tt.name+" "+path, func(t *testing.T) {
				recorder := sendTwoFactor(
					&fakeTwoFactorManager{err: tt.err},
					http.MethodPost,
					path,
					`{"code":"123456"}`,
				)

				if recorder.Code != tt.wantStatus {
					t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
				}
				assertErrorBody(t, recorder, tt.wantCode)
			})
		}
	}
}

func TestTwoFactorControllerChecksACode(t *testing.T) {
	for _, path := range []string{"/enrollment/confirm", "/verify"} {
		t.Run(path, func(t *testing.T) {
			manager := &fakeTwoFactorManager{}

			recorder := sendTwoFactor(manager, http.MethodPost, path, `{"code":"123456"}`)

			if recorder.Code != http.StatusNoContent || manager.gotCode != "123456" {
				t.Fatalf("status, code = %d, %q, want %d, 123456", recorder.Code, manager.gotCode, http.StatusNoContent)
			}
		})
	}
}

func TestTwoFactorControllerRejectsAnInvalidBody(t *testing.T) {
	for _, path := range []string{"/enrollment/confirm", "/verify"} {
		t.Run(path, func(t *testing.T) {
			recorder := sendTwoFactor(&fakeTwoFactorManager{}, http.MethodPost, path, `{"code":123456}`)

			if recorder.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadRequest)
			}
			assertErrorBody(t, recorder, api.ErrorCodeInvalidBody)
		})
	}
}
