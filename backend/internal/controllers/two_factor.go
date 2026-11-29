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

// TwoFactorManager enrolls the admins in two-factor authentication and verifies their codes.
type TwoFactorManager interface {
	StartEnrollment(ctx context.Context, user services.SessionUser) (services.TwoFactorEnrollment, error)
	ConfirmEnrollment(ctx context.Context, user services.SessionUser, code string) error
	Verify(ctx context.Context, user services.SessionUser, code string) error
}

// TwoFactorController serves the two-factor routes of the admins.
type TwoFactorController struct {
	twoFactor TwoFactorManager
	logger    *slog.Logger
}

// NewTwoFactorController creates a TwoFactorController.
func NewTwoFactorController(twoFactor TwoFactorManager, logger *slog.Logger) *TwoFactorController {
	return &TwoFactorController{twoFactor: twoFactor, logger: logger}
}

// StartTwoFactorEnrollment answers with a new secret to scan.
func (c *TwoFactorController) StartTwoFactorEnrollment(w http.ResponseWriter, r *http.Request) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	enrollment, err := c.twoFactor.StartEnrollment(r.Context(), user)
	if err != nil {
		c.writeError(w, "start two-factor enrollment", err)
		return
	}
	views.WriteJSON(
		w,
		c.logger,
		http.StatusOK,
		views.NewTwoFactorEnrollment(enrollment.Secret, enrollment.URI, enrollment.QRCode),
	)
}

// ConfirmTwoFactorEnrollment enables two-factor authentication with a first code.
func (c *TwoFactorController) ConfirmTwoFactorEnrollment(w http.ResponseWriter, r *http.Request) {
	c.withCode(w, r, "confirm two-factor enrollment", c.twoFactor.ConfirmEnrollment)
}

// VerifyTwoFactorCode verifies the session with a code.
func (c *TwoFactorController) VerifyTwoFactorCode(w http.ResponseWriter, r *http.Request) {
	c.withCode(w, r, "verify two-factor code", c.twoFactor.Verify)
}

func (c *TwoFactorController) withCode(
	w http.ResponseWriter,
	r *http.Request,
	action string,
	check func(ctx context.Context, user services.SessionUser, code string) error,
) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.TwoFactorCode
	if code, ok := decodeJSONBody(r, &body); !ok {
		views.WriteError(w, c.logger, code)
		return
	}
	if err := check(r.Context(), user, body.Code); err != nil {
		c.writeError(w, action, err)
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
	case errors.Is(err, services.ErrTwoFactorAlreadyEnrolled):
		views.WriteError(w, c.logger, api.ErrorCodeTwoFactorAlreadyEnrolled)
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
