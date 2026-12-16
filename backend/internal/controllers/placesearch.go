package controllers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

// PlaceFinder finds new places by name or address, and the address of a point, for an account.
type PlaceFinder interface {
	Search(ctx context.Context, userID uuid.UUID, query string, near external.Position, language string) (
		[]services.FoundPlace,
		error,
	)
	Address(ctx context.Context, userID uuid.UUID, at external.Position, language string) (
		services.FoundAddress,
		error,
	)
}

// PlaceSearchController serves the search for new places and the address under a pin. RequireSession and
// RequireActiveAccount guard its routes.
type PlaceSearchController struct {
	finder PlaceFinder
	logger *slog.Logger
}

// NewPlaceSearchController creates a PlaceSearchController.
func NewPlaceSearchController(finder PlaceFinder, logger *slog.Logger) *PlaceSearchController {
	return &PlaceSearchController{finder: finder, logger: logger}
}

// SearchPlaces answers the places matching a name or an address, nearest to the map's center first.
func (c *PlaceSearchController) SearchPlaces(w http.ResponseWriter, r *http.Request, params api.SearchPlacesParams) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	near := external.Position{Latitude: params.Lat, Longitude: params.Lon}
	places, err := c.finder.Search(r.Context(), user.ID, params.Q, near, string(params.Lang))
	if err != nil {
		c.writeError(w, "search places", err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewFoundPlaces(places))
}

// GetPlaceAddress answers the approximate address of a point.
func (c *PlaceSearchController) GetPlaceAddress(
	w http.ResponseWriter,
	r *http.Request,
	params api.GetPlaceAddressParams,
) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	at := external.Position{Latitude: params.Lat, Longitude: params.Lon}
	address, err := c.finder.Address(r.Context(), user.ID, at, string(params.Lang))
	if err != nil {
		c.writeError(w, "find place address", err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewPlaceAddress(address))
}

func (c *PlaceSearchController) sessionUser(w http.ResponseWriter, r *http.Request) (services.SessionUser, bool) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("place search route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
	return user, ok
}

// writeError answers why Photon could not: the service already logged its failures.
func (c *PlaceSearchController) writeError(w http.ResponseWriter, action string, err error) {
	switch {
	case errors.Is(err, services.ErrInvalidSearch):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
	case errors.Is(err, services.ErrSearchDailyLimit):
		views.WriteError(w, c.logger, api.ErrorCodeDailyLimit)
	case errors.Is(err, services.ErrSearchUnavailable):
		views.WriteError(w, c.logger, api.ErrorCodeSearchUnavailable)
	default:
		c.logger.Error(action, "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
