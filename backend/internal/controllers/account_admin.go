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
	List(ctx context.Context, status *string, cursor string) ([]services.Account, string, error)
	ChangeStatus(
		ctx context.Context,
		admin services.SessionUser,
		accountID uuid.UUID,
		status string,
	) (services.Account, error)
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
	var status *string
	if params.Status != nil {
		if !params.Status.Valid() {
			views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
			return
		}
		status = (*string)(params.Status)
	}
	var cursor string
	if params.Cursor != nil {
		cursor = *params.Cursor
	}

	accounts, nextCursor, err := c.accounts.List(r.Context(), status, cursor)
	if errors.Is(err, services.ErrInvalidAccountCursor) {
		views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
		return
	}
	if err != nil {
		c.logger.Error("list accounts", "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	items := make([]api.AdminAccount, len(accounts))
	for i, account := range accounts {
		items[i] = newAdminAccount(account)
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewAdminAccountPage(items, nextCursor))
}

// UpdateAdminAccount approves, refuses or suspends an account.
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
	views.WriteJSON(w, c.logger, http.StatusOK, newAdminAccount(account))
}

// UnblockAdminAccount unblocks an account with the two-factor code of the admin.
func (c *AccountAdminController) UnblockAdminAccount(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	admin, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("unblock account: route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	var body api.TwoFactorCode
	if code, ok := decodeJSONBody(r, &body); !ok {
		views.WriteError(w, c.logger, code)
		return
	}

	account, err := c.accounts.Unblock(r.Context(), admin, id, body.Code)
	if err != nil {
		c.writeError(w, err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, newAdminAccount(account))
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
		c.logger.Warn("unblock blocked: too many wrong codes on one account")
		views.WriteError(w, c.logger, api.ErrorCodeRateLimited)
	default:
		c.logger.Error("change account status", "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}

func newAdminAccount(account services.Account) api.AdminAccount {
	return views.NewAdminAccount(account.ID, account.Email, account.Status, account.Role, account.CreatedAt)
}
