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

// PlaceHoursFinder looks the opening hours of a user's place up in OpenStreetMap, and the practical details of a
// place about to be added.
type PlaceHoursFinder interface {
	Lookup(ctx context.Context, userID, id uuid.UUID) (services.Place, error)
	Info(ctx context.Context, userID uuid.UUID, target services.OSMTarget) (services.OSMInfo, error)
}

// PlaceHoursController serves what is read of a place in OpenStreetMap: the opening hours of a saved one, the
// practical details of one about to be added. RequireSession and RequireActiveAccount guard its routes.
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
	place, err := c.finder.Lookup(r.Context(), user.ID, id)
	switch {
	case err == nil:
		views.WriteJSON(w, c.logger, http.StatusOK, views.NewPlace(place))
	case errors.Is(err, services.ErrPlaceNotFound):
		views.WriteError(w, c.logger, api.ErrorCodeNotFound)
	case errors.Is(err, services.ErrManualHours):
		views.WriteError(w, c.logger, api.ErrorCodeManualHours)
	default:
		c.writeLookupError(w, "look up place hours", err)
	}
}

// GetPlaceOsmInfo returns what OpenStreetMap tells of a place about to be added by the session user.
func (c *PlaceHoursController) GetPlaceOsmInfo(
	w http.ResponseWriter,
	r *http.Request,
	params api.GetPlaceOsmInfoParams,
) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("place OSM info route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	target := services.OSMTarget{
		OSMRef:    valueOr(params.OsmRef, ""),
		Latitude:  valueOr(params.Lat, 0),
		Longitude: valueOr(params.Lon, 0),
		Name:      valueOr(params.Name, ""),
	}
	info, err := c.finder.Info(r.Context(), user.ID, target)
	switch {
	case err == nil:
		views.WriteJSON(w, c.logger, http.StatusOK, views.NewOSMInfo(info))
	case errors.Is(err, services.ErrInvalidPlace):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidPlace)
	default:
		c.writeLookupError(w, "get place OSM info", err)
	}
}

// writeLookupError answers the errors both routes share: the daily limit, Nominatim not answering, anything else.
func (c *PlaceHoursController) writeLookupError(w http.ResponseWriter, action string, err error) {
	switch {
	case errors.Is(err, services.ErrDailyLimit):
		views.WriteError(w, c.logger, api.ErrorCodeDailyLimit)
	case errors.Is(err, services.ErrSearchUnavailable):
		// The service already logged the failure of Nominatim.
		views.WriteError(w, c.logger, api.ErrorCodeSearchUnavailable)
	default:
		c.logger.Error(action, "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}

// valueOr is the optional query parameter's value, or `fallback` when it is missing.
func valueOr[T any](value *T, fallback T) T {
	if value == nil {
		return fallback
	}
	return *value
}
