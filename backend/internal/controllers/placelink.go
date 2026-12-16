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

// PlaceLinkFinder reads the place of a Google Maps link, for an account.
type PlaceLinkFinder interface {
	Find(ctx context.Context, userID uuid.UUID, text, language string) (services.LinkedPlace, error)
}

// PlaceLinkController serves the place of a Google Maps link pasted in the search bar. RequireSession and
// RequireActiveAccount guard its route.
type PlaceLinkController struct {
	finder PlaceLinkFinder
	logger *slog.Logger
}

// NewPlaceLinkController creates a PlaceLinkController.
func NewPlaceLinkController(finder PlaceLinkFinder, logger *slog.Logger) *PlaceLinkController {
	return &PlaceLinkController{finder: finder, logger: logger}
}

// GetGoogleMapsPlace answers the place of a Google Maps link.
func (c *PlaceLinkController) GetGoogleMapsPlace(
	w http.ResponseWriter,
	r *http.Request,
	params api.GetGoogleMapsPlaceParams,
) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("google maps link route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	place, err := c.finder.Find(r.Context(), user.ID, params.Url, string(params.Lang))
	switch {
	case err == nil:
		views.WriteJSON(w, c.logger, http.StatusOK, views.NewLinkedPlace(place))
	case errors.Is(err, services.ErrInvalidLink):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
	case errors.Is(err, services.ErrNotAPlace):
		views.WriteError(w, c.logger, api.ErrorCodeNotAPlace)
	case errors.Is(err, services.ErrDailyLimit):
		views.WriteError(w, c.logger, api.ErrorCodeDailyLimit)
	case errors.Is(err, services.ErrSearchUnavailable):
		// The service already logged the failure of Google.
		views.WriteError(w, c.logger, api.ErrorCodeSearchUnavailable)
	default:
		c.logger.Error("read google maps link", "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
