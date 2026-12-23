package controllers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

// AccountManager lists the accounts and changes their status for the admins.
type AccountManager interface {
	List(ctx context.Context, filter services.AccountFilter, cursor string) (services.AccountPage, error)
	ChangeStatus(
		ctx context.Context,
		admin services.SessionUser,
		accountID uuid.UUID,
		status string,
	) (services.Account, error)
	Approve(ctx context.Context, admin services.SessionUser, accountID uuid.UUID, code string) (services.Account, error)
	Unblock(ctx context.Context, admin services.SessionUser, accountID uuid.UUID, code string) (services.Account, error)
}

// AccountAdminController serves the account management of the admin panel. RequireAdmin guards its routes.
type AccountAdminController struct {
	accounts AccountManager
	logger   *slog.Logger
}

// NewAccountAdminController creates an AccountAdminController.
func NewAccountAdminController(accounts AccountManager, logger *slog.Logger) *AccountAdminController {
	return &AccountAdminController{accounts: accounts, logger: logger}
}

// ListAdminAccounts answers with a page of accounts.
func (c *AccountAdminController) ListAdminAccounts(
	w http.ResponseWriter,
	r *http.Request,
	params api.ListAdminAccountsParams,
) {
	var filter services.AccountFilter
	if params.Status != nil {
		if !params.Status.Valid() {
			views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
			return
		}
		filter.Status = (*string)(params.Status)
	}
	if params.Q != nil {
		filter.Search = *params.Q
	}
	var cursor string
	if params.Cursor != nil {
		cursor = *params.Cursor
	}

	page, err := c.accounts.List(r.Context(), filter, cursor)
	if errors.Is(err, services.ErrInvalidAccountCursor) || errors.Is(err, services.ErrInvalidAccountSearch) {
		views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
		return
	}
	if err != nil {
		c.logger.Error("list accounts", "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewAdminAccountPage(page))
}

// UpdateAdminAccount refuses or suspends an account.
func (c *AccountAdminController) UpdateAdminAccount(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	admin, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("update account: route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	var body api.UpdateAccountStatusRequest
	if code, ok := decodeJSONBody(r, &body); !ok {
		views.WriteError(w, c.logger, code)
		return
	}
	if !body.Status.Valid() {
		views.WriteError(w, c.logger, api.ErrorCodeInvalidBody)
		return
	}

	account, err := c.accounts.ChangeStatus(r.Context(), admin, id, string(body.Status))
	if err != nil {
		c.writeError(w, err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewAdminAccount(account))
}

// ApproveAdminAccount approves a pending account with the two-factor code of the admin.
func (c *AccountAdminController) ApproveAdminAccount(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	c.withCode(w, r, "approve account", func(admin services.SessionUser, code string) (services.Account, error) {
		return c.accounts.Approve(r.Context(), admin, id, code)
	})
}

// UnblockAdminAccount unblocks an account with the two-factor code of the admin.
func (c *AccountAdminController) UnblockAdminAccount(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	c.withCode(w, r, "unblock account", func(admin services.SessionUser, code string) (services.Account, error) {
		return c.accounts.Unblock(r.Context(), admin, id, code)
	})
}

// withCode reads the admin's two-factor code from the body, runs the action that gives an access and answers with the
// account it changed.
func (c *AccountAdminController) withCode(
	w http.ResponseWriter,
	r *http.Request,
	action string,
	run func(admin services.SessionUser, code string) (services.Account, error),
) {
	admin, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error(action + ": route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	var body api.TwoFactorCode
	if code, ok := decodeJSONBody(r, &body); !ok {
		views.WriteError(w, c.logger, code)
		return
	}

	account, err := run(admin, body.Code)
	if err != nil {
		c.writeError(w, err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewAdminAccount(account))
}

func (c *AccountAdminController) writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, services.ErrAccountNotFound):
		views.WriteError(w, c.logger, api.ErrorCodeNotFound)
	case errors.Is(err, services.ErrInvalidStatusTransition):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidStatusTransition)
	case errors.Is(err, services.ErrAdminAccountProtected):
		views.WriteError(w, c.logger, api.ErrorCodeAdminAccountProtected)
	case errors.Is(err, services.ErrInvalidTwoFactorCode):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidTwoFactorCode)
	case errors.Is(err, services.ErrTooManyTwoFactorFailures):
		c.logger.Warn("admin action blocked: too many wrong codes on one account")
		views.WriteError(w, c.logger, api.ErrorCodeRateLimited)
	default:
		c.logger.Error("change account status", "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
