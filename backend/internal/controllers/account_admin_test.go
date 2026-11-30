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
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

type fakeAccountManager struct {
	err        error
	gotStatus  *string
	gotPage    int
	gotChange  string
	gotCode    string
	gotAccount uuid.UUID
}

var testAccount = services.Account{
	ID:        uuid.New(),
	Email:     "bob@example.com",
	Status:    "active",
	Role:      "user",
	CreatedAt: time.Date(2026, 11, 1, 12, 0, 0, 0, time.UTC),
}

func (m *fakeAccountManager) List(_ context.Context, status *string, page int) ([]services.Account, bool, error) {
	m.gotStatus, m.gotPage = status, page
	return []services.Account{testAccount}, true, m.err
}

func (m *fakeAccountManager) ChangeStatus(
	_ context.Context,
	_ services.SessionUser,
	accountID uuid.UUID,
	status, code string,
) (services.Account, error) {
	m.gotAccount, m.gotChange, m.gotCode = accountID, status, code
	return testAccount, m.err
}

// sendAccountAdmin serves one request through RequireSession, as the router does.
func sendAccountAdmin(manager *fakeAccountManager, method, target, body string) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewAccountAdminController(manager, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Get("/admin/users", func(w http.ResponseWriter, r *http.Request) {
		var params api.ListAdminAccountsParams
		if status := r.URL.Query().Get("status"); status != "" {
			value := api.AccountStatus(status)
			params.Status = &value
		}
		controller.ListAdminAccounts(w, r, params)
	})
	protected.Patch("/admin/users/{id}", func(w http.ResponseWriter, r *http.Request) {
		controller.UpdateAdminAccount(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	request := httptest.NewRequest(method, target, strings.NewReader(body))
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestAccountAdminControllerList(t *testing.T) {
	manager := &fakeAccountManager{}

	recorder := sendAccountAdmin(manager, http.MethodGet, "/admin/users?status=pending", "")

	if recorder.Code != http.StatusOK || manager.gotStatus == nil || *manager.gotStatus != "pending" ||
		manager.gotPage != 1 {
		t.Fatalf(
			"status %d, filter %v, page %d, want 200, pending, 1",
			recorder.Code,
			manager.gotStatus,
			manager.gotPage,
		)
	}
	var body map[string]any
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	accounts, _ := body["accounts"].([]any)
	account, _ := accounts[0].(map[string]any)
	// Exactly the public fields: no password hash nor two-factor secret.
	if body["hasMore"] != true || len(account) != 5 || account["email"] != testAccount.Email ||
		account["createdAt"] != "2026-11-01T12:00:00Z" {
		t.Fatalf("body = %v, want one public account and hasMore", body)
	}
}

func TestAccountAdminControllerListRejectsAnUnknownStatus(t *testing.T) {
	recorder := sendAccountAdmin(&fakeAccountManager{}, http.MethodGet, "/admin/users?status=deleted", "")

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadRequest)
	}
	assertErrorBody(t, recorder, api.ErrorCodeInvalidParameter)
}

func TestAccountAdminControllerUpdate(t *testing.T) {
	manager := &fakeAccountManager{}
	target := "/admin/users/" + testAccount.ID.String()

	recorder := sendAccountAdmin(manager, http.MethodPatch, target, `{"status":"active","code":"123456"}`)

	if recorder.Code != http.StatusOK || manager.gotAccount != testAccount.ID || manager.gotChange != "active" ||
		manager.gotCode != "123456" {
		t.Fatalf("status %d, got %+v, want 200 with the account, the status and the code", recorder.Code, manager)
	}
}

func TestAccountAdminControllerUpdateErrors(t *testing.T) {
	tests := []struct {
		name       string
		body       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{name: "unknown status", body: `{"status":"pending"}`, wantStatus: 400, wantCode: api.ErrorCodeInvalidBody},
		{
			name:       "unknown account",
			body:       `{"status":"active"}`,
			err:        services.ErrAccountNotFound,
			wantStatus: http.StatusNotFound,
			wantCode:   api.ErrorCodeNotFound,
		},
		{
			name:       "transition not allowed",
			body:       `{"status":"suspended"}`,
			err:        services.ErrInvalidStatusTransition,
			wantStatus: http.StatusConflict,
			wantCode:   api.ErrorCodeInvalidStatusTransition,
		},
		{
			name:       "admin account",
			body:       `{"status":"suspended"}`,
			err:        services.ErrAdminAccountProtected,
			wantStatus: http.StatusForbidden,
			wantCode:   api.ErrorCodeAdminAccountProtected,
		},
		{
			name:       "unblock without a code",
			body:       `{"status":"active"}`,
			err:        services.ErrUnblockCodeRequired,
			wantStatus: http.StatusForbidden,
			wantCode:   api.ErrorCodeUnblockCodeRequired,
		},
		{
			name:       "wrong code",
			body:       `{"status":"active","code":"000000"}`,
			err:        services.ErrInvalidTwoFactorCode,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidTwoFactorCode,
		},
		{
			name:       "too many wrong codes",
			body:       `{"status":"active","code":"000000"}`,
			err:        services.ErrTooManyTwoFactorFailures,
			wantStatus: http.StatusTooManyRequests,
			wantCode:   api.ErrorCodeRateLimited,
		},
		{
			name:       "database failure",
			body:       `{"status":"active"}`,
			err:        errors.New("connection reset"),
			wantStatus: http.StatusInternalServerError,
			wantCode:   api.ErrorCodeInternalError,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := sendAccountAdmin(
				&fakeAccountManager{err: tt.err},
				http.MethodPatch,
				"/admin/users/"+testAccount.ID.String(),
				tt.body,
			)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			assertErrorBody(t, recorder, tt.wantCode)
		})
	}
}
