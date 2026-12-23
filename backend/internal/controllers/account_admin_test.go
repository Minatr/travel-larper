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
	gotFilter  services.AccountFilter
	gotCursor  string
	gotChange  string
	gotCode    string
	gotAccount uuid.UUID
	gotAction  string
}

var testAccount = services.Account{
	ID:              uuid.New(),
	Email:           "bob@example.com",
	DisplayName:     "Bob",
	Status:          "active",
	Role:            "user",
	CreatedAt:       time.Date(2026, 11, 1, 12, 0, 0, 0, time.UTC),
	StatusChangedAt: time.Date(2026, 11, 2, 9, 30, 0, 0, time.UTC),
}

func (m *fakeAccountManager) List(
	_ context.Context,
	filter services.AccountFilter,
	cursor string,
) (services.AccountPage, error) {
	m.gotFilter, m.gotCursor = filter, cursor
	page := services.AccountPage{
		Accounts:   []services.Account{testAccount},
		NextCursor: "next",
		Counts:     services.AccountCounts{Pending: 2, Active: 7, Suspended: 1},
	}
	return page, m.err
}

func (m *fakeAccountManager) ChangeStatus(
	_ context.Context,
	_ services.SessionUser,
	accountID uuid.UUID,
	status string,
) (services.Account, error) {
	m.gotAccount, m.gotChange = accountID, status
	return testAccount, m.err
}

func (m *fakeAccountManager) Approve(
	_ context.Context,
	_ services.SessionUser,
	accountID uuid.UUID,
	code string,
) (services.Account, error) {
	m.gotAccount, m.gotCode, m.gotAction = accountID, code, "approve"
	return testAccount, m.err
}

func (m *fakeAccountManager) Unblock(
	_ context.Context,
	_ services.SessionUser,
	accountID uuid.UUID,
	code string,
) (services.Account, error) {
	m.gotAccount, m.gotCode, m.gotAction = accountID, code, "unblock"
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
		if cursor := r.URL.Query().Get("cursor"); cursor != "" {
			params.Cursor = &cursor
		}
		if search := r.URL.Query().Get("q"); search != "" {
			params.Q = &search
		}
		controller.ListAdminAccounts(w, r, params)
	})
	protected.Patch("/admin/users/{id}", func(w http.ResponseWriter, r *http.Request) {
		controller.UpdateAdminAccount(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	protected.Post("/admin/users/{id}/unblock", func(w http.ResponseWriter, r *http.Request) {
		controller.UnblockAdminAccount(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	protected.Post("/admin/users/{id}/approve", func(w http.ResponseWriter, r *http.Request) {
		controller.ApproveAdminAccount(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	request := httptest.NewRequest(method, target, strings.NewReader(body))
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestAccountAdminControllerList(t *testing.T) {
	manager := &fakeAccountManager{}

	recorder := sendAccountAdmin(manager, http.MethodGet, "/admin/users?status=pending&cursor=previous&q=lea", "")

	filter := manager.gotFilter
	if recorder.Code != http.StatusOK || filter.Status == nil || *filter.Status != "pending" ||
		filter.Search != "lea" || manager.gotCursor != "previous" {
		t.Fatalf(
			"status %d, filter %+v, cursor %q, want 200, pending, lea, previous",
			recorder.Code,
			filter,
			manager.gotCursor,
		)
	}
	var body map[string]any
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	accounts, _ := body["accounts"].([]any)
	account, _ := accounts[0].(map[string]any)
	// Exactly the public fields: no password hash nor two-factor secret.
	if body["nextCursor"] != "next" || len(account) != 7 || account["email"] != testAccount.Email ||
		account["displayName"] != "Bob" || account["createdAt"] != "2026-11-01T12:00:00Z" ||
		account["statusChangedAt"] != "2026-11-02T09:30:00Z" {
		t.Fatalf("body = %v, want one public account and the next cursor", body)
	}
	counts, _ := body["counts"].(map[string]any)
	if counts["pending"] != 2.0 || counts["active"] != 7.0 || counts["suspended"] != 1.0 || counts["refused"] != 0.0 {
		t.Fatalf("counts = %v, want 2 pending, 7 active, 1 suspended, 0 refused", body["counts"])
	}
}

func TestAccountAdminControllerListRejectsAnInvalidSearch(t *testing.T) {
	manager := &fakeAccountManager{err: services.ErrInvalidAccountSearch}

	recorder := sendAccountAdmin(manager, http.MethodGet, "/admin/users?q=far-too-long", "")

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadRequest)
	}
	assertErrorBody(t, recorder, api.ErrorCodeInvalidParameter)
}

func TestAccountAdminControllerListRejectsAnUnknownStatus(t *testing.T) {
	recorder := sendAccountAdmin(&fakeAccountManager{}, http.MethodGet, "/admin/users?status=deleted", "")

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadRequest)
	}
	assertErrorBody(t, recorder, api.ErrorCodeInvalidParameter)
}

func TestAccountAdminControllerListRejectsAnInvalidCursor(t *testing.T) {
	manager := &fakeAccountManager{err: services.ErrInvalidAccountCursor}

	recorder := sendAccountAdmin(manager, http.MethodGet, "/admin/users?cursor=forged", "")

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadRequest)
	}
	assertErrorBody(t, recorder, api.ErrorCodeInvalidParameter)
}

func TestAccountAdminControllerUpdate(t *testing.T) {
	manager := &fakeAccountManager{}
	target := "/admin/users/" + testAccount.ID.String()

	recorder := sendAccountAdmin(manager, http.MethodPatch, target, `{"status":"suspended"}`)

	if recorder.Code != http.StatusOK || manager.gotAccount != testAccount.ID || manager.gotChange != "suspended" {
		t.Fatalf("status %d, got %+v, want 200 with the account and the status", recorder.Code, manager)
	}
}

func TestAccountAdminControllerActionsWithACode(t *testing.T) {
	for _, action := range []string{"approve", "unblock"} {
		t.Run(action, func(t *testing.T) {
			manager := &fakeAccountManager{}
			target := "/admin/users/" + testAccount.ID.String() + "/" + action

			recorder := sendAccountAdmin(manager, http.MethodPost, target, `{"code":"123456"}`)

			if recorder.Code != http.StatusOK || manager.gotAction != action || manager.gotAccount != testAccount.ID ||
				manager.gotCode != "123456" {
				t.Fatalf("status %d, got %+v, want 200 with the account and the code", recorder.Code, manager)
			}
		})
	}
}

func TestAccountAdminControllerUpdateErrors(t *testing.T) {
	tests := []struct {
		name string
		// path is appended to the account route: empty for PATCH, /unblock for its POST.
		path       string
		body       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{name: "unknown status", body: `{"status":"pending"}`, wantStatus: 400, wantCode: api.ErrorCodeInvalidBody},
		{
			// Approving gives an access: only through its own route, with a code.
			name:       "approve without a code",
			body:       `{"status":"active"}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			name:       "unknown account",
			body:       `{"status":"refused"}`,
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
			name:       "wrong code",
			path:       "/unblock",
			body:       `{"code":"000000"}`,
			err:        services.ErrInvalidTwoFactorCode,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidTwoFactorCode,
		},
		{
			name:       "wrong code to approve",
			path:       "/approve",
			body:       `{"code":"000000"}`,
			err:        services.ErrInvalidTwoFactorCode,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidTwoFactorCode,
		},
		{
			name:       "too many wrong codes",
			path:       "/unblock",
			body:       `{"code":"000000"}`,
			err:        services.ErrTooManyTwoFactorFailures,
			wantStatus: http.StatusTooManyRequests,
			wantCode:   api.ErrorCodeRateLimited,
		},
		{
			name:       "database failure",
			body:       `{"status":"suspended"}`,
			err:        errors.New("connection reset"),
			wantStatus: http.StatusInternalServerError,
			wantCode:   api.ErrorCodeInternalError,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			method := http.MethodPatch
			if tt.path != "" {
				method = http.MethodPost
			}
			recorder := sendAccountAdmin(
				&fakeAccountManager{err: tt.err},
				method,
				"/admin/users/"+testAccount.ID.String()+tt.path,
				tt.body,
			)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			assertErrorBody(t, recorder, tt.wantCode)
		})
	}
}
