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

// AccountSettings changes the settings of one's own account.
type AccountSettings interface {
	SetLanguage(ctx context.Context, userID uuid.UUID, language string) error
	Rename(ctx context.Context, userID uuid.UUID, name string) (string, error)
	ChangePassword(ctx context.Context, user services.SessionUser, current, next string) error
	DeleteAccount(ctx context.Context, user services.SessionUser, password string) error
}

// AccountSettingsController serves the settings of the profile: preferences, password and deletion of the account.
type AccountSettingsController struct {
	settings      AccountSettings
	secureCookies bool
	logger        *slog.Logger
}

// NewAccountSettingsController creates an AccountSettingsController.
func NewAccountSettingsController(
	settings AccountSettings,
	secureCookies bool,
	logger *slog.Logger,
) *AccountSettingsController {
	return &AccountSettingsController{settings: settings, secureCookies: secureCookies, logger: logger}
}

// UpdatePreferences saves the preferences sent and answers with the user.
func (c *AccountSettingsController) UpdatePreferences(w http.ResponseWriter, r *http.Request) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.PreferencesUpdate
	if code, ok := decodeJSONBody(r, &body); !ok {
		views.WriteError(w, c.logger, code)
		return
	}
	if body.Language != nil && !body.Language.Valid() {
		views.WriteError(w, c.logger, api.ErrorCodeInvalidBody)
		return
	}
	// The name first: refused, nothing is saved.
	if body.DisplayName != nil {
		name, err := c.settings.Rename(r.Context(), user.ID, *body.DisplayName)
		if errors.Is(err, services.ErrInvalidDisplayName) {
			views.WriteError(w, c.logger, api.ErrorCodeInvalidDisplayName)
			return
		}
		if err != nil {
			c.logger.Error("update preferences", "error", err)
			views.WriteError(w, c.logger, api.ErrorCodeInternalError)
			return
		}
		user.DisplayName = name
	}
	if body.Language != nil {
		language := string(*body.Language)
		if err := c.settings.SetLanguage(r.Context(), user.ID, language); err != nil {
			c.logger.Error("update preferences", "error", err)
			views.WriteError(w, c.logger, api.ErrorCodeInternalError)
			return
		}
		user.Language = &language
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewCurrentUser(user))
}

// ChangePassword replaces the password; the other sessions of the account are closed, this one stays.
func (c *AccountSettingsController) ChangePassword(w http.ResponseWriter, r *http.Request) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.PasswordChange
	if code, ok := decodeJSONBody(r, &body, "currentPassword", "newPassword"); !ok {
		views.WriteError(w, c.logger, code)
		return
	}
	err := c.settings.ChangePassword(r.Context(), user, body.CurrentPassword, body.NewPassword)
	if err != nil {
		c.writeSettingsError(w, "change password", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// DeleteAccount deletes the account and clears the session cookie: its sessions went with it.
func (c *AccountSettingsController) DeleteAccount(w http.ResponseWriter, r *http.Request) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.AccountDeletion
	if code, ok := decodeJSONBody(r, &body, "password"); !ok {
		views.WriteError(w, c.logger, code)
		return
	}
	if err := c.settings.DeleteAccount(r.Context(), user, body.Password); err != nil {
		c.writeSettingsError(w, "delete account", err)
		return
	}
	views.ClearSessionCookie(w, c.secureCookies)
	w.WriteHeader(http.StatusNoContent)
}

func (c *AccountSettingsController) sessionUser(w http.ResponseWriter, r *http.Request) (services.SessionUser, bool) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("account settings: route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
	return user, ok
}

func (c *AccountSettingsController) writeSettingsError(w http.ResponseWriter, action string, err error) {
	switch {
	case errors.Is(err, services.ErrWrongPassword):
		views.WriteError(w, c.logger, api.ErrorCodeWrongPassword)
	case errors.Is(err, services.ErrTooManyLoginFailures):
		c.logger.Warn("blocked: too many failures on one account", "action", action)
		views.WriteError(w, c.logger, api.ErrorCodeRateLimited)
	case errors.Is(err, services.ErrPasswordTooShort):
		views.WriteError(w, c.logger, api.ErrorCodePasswordTooShort)
	case errors.Is(err, services.ErrPasswordTooLong):
		views.WriteError(w, c.logger, api.ErrorCodePasswordTooLong)
	case errors.Is(err, services.ErrAdminAccountProtected):
		views.WriteError(w, c.logger, api.ErrorCodeAdminAccountProtected)
	case errors.Is(err, services.ErrAccountRefused):
		views.WriteError(w, c.logger, api.ErrorCodeAccountRefused)
	case errors.Is(err, services.ErrAccountSuspended):
		views.WriteError(w, c.logger, api.ErrorCodeAccountSuspended)
	case errors.Is(err, services.ErrInvalidStatusTransition):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidStatusTransition)
	case errors.Is(err, services.ErrInvalidSession):
		views.ClearSessionCookie(w, c.secureCookies)
		views.WriteError(w, c.logger, api.ErrorCodeUnauthorized)
	default:
		c.logger.Error(action, "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
