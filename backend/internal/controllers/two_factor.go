package controllers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

// TwoFactorManager verifies the two-factor codes of the admins.
type TwoFactorManager interface {
	Verify(ctx context.Context, user services.SessionUser, code string) error
}

// TwoFactorController serves the two-factor route of the admins; the enrollment only runs on the server.
type TwoFactorController struct {
	twoFactor TwoFactorManager
	logger    *slog.Logger
}

// NewTwoFactorController creates a TwoFactorController.
func NewTwoFactorController(twoFactor TwoFactorManager, logger *slog.Logger) *TwoFactorController {
	return &TwoFactorController{twoFactor: twoFactor, logger: logger}
}

// VerifyTwoFactorCode verifies the session with a code.
func (c *TwoFactorController) VerifyTwoFactorCode(w http.ResponseWriter, r *http.Request) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.TwoFactorCode
	if code, ok := decodeJSONBody(r, &body); !ok {
		views.WriteError(w, c.logger, code)
		return
	}
	if err := c.twoFactor.Verify(r.Context(), user, body.Code); err != nil {
		c.writeError(w, "verify two-factor code", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c *TwoFactorController) sessionUser(w http.ResponseWriter, r *http.Request) (services.SessionUser, bool) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("two-factor route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
	return user, ok
}

func (c *TwoFactorController) writeError(w http.ResponseWriter, action string, err error) {
	switch {
	case errors.Is(err, services.ErrAdminRequired):
		views.WriteError(w, c.logger, api.ErrorCodeAdminRequired)
	case errors.Is(err, services.ErrTwoFactorNotEnrolled):
		views.WriteError(w, c.logger, api.ErrorCodeTwoFactorNotEnrolled)
	case errors.Is(err, services.ErrInvalidTwoFactorCode):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidTwoFactorCode)
	case errors.Is(err, services.ErrTooManyTwoFactorFailures):
		c.logger.Warn("two-factor code blocked: too many wrong codes on one account")
		views.WriteError(w, c.logger, api.ErrorCodeRateLimited)
	default:
		c.logger.Error(action, "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
