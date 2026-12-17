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

// PlaceHoursFinder looks the opening hours of a user's place up in OpenStreetMap.
type PlaceHoursFinder interface {
	Lookup(ctx context.Context, userID, id uuid.UUID) (services.HoursLookup, error)
}

// PlaceHoursController serves the lookup of a place's opening hours. RequireSession and RequireActiveAccount guard its
// route.
type PlaceHoursController struct {
	finder PlaceHoursFinder
	logger *slog.Logger
}

// NewPlaceHoursController creates a PlaceHoursController.
func NewPlaceHoursController(finder PlaceHoursFinder, logger *slog.Logger) *PlaceHoursController {
	return &PlaceHoursController{finder: finder, logger: logger}
}

// LookupPlaceHours looks the hours of one of the session user's places up in OpenStreetMap, and saves them.
func (c *PlaceHoursController) LookupPlaceHours(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("place hours route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	lookup, err := c.finder.Lookup(r.Context(), user.ID, id)
	switch {
	case err == nil:
		views.WriteJSON(w, c.logger, http.StatusOK, views.NewHoursLookup(lookup))
	case errors.Is(err, services.ErrPlaceNotFound):
		views.WriteError(w, c.logger, api.ErrorCodeNotFound)
	case errors.Is(err, services.ErrManualHours):
		views.WriteError(w, c.logger, api.ErrorCodeManualHours)
	case errors.Is(err, services.ErrDailyLimit):
		views.WriteError(w, c.logger, api.ErrorCodeDailyLimit)
	case errors.Is(err, services.ErrSearchUnavailable):
		// The service already logged the failure of Overpass.
		views.WriteError(w, c.logger, api.ErrorCodeSearchUnavailable)
	default:
		c.logger.Error("look up place hours", "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
