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

// PlaceKeeper manages the places of the users' libraries.
type PlaceKeeper interface {
	List(ctx context.Context, userID uuid.UUID, country string) ([]services.Place, error)
	ListAll(ctx context.Context, userID uuid.UUID) ([]services.Place, error)
	Create(ctx context.Context, userID uuid.UUID, place services.NewPlace) (services.Place, error)
	Update(ctx context.Context, userID, id uuid.UUID, changes services.PlaceChanges) (services.Place, error)
	Delete(ctx context.Context, userID, id uuid.UUID) error
	SetHours(ctx context.Context, userID, id uuid.UUID, days [][]services.TimeRange) (services.Place, error)
	DeleteHours(ctx context.Context, userID, id uuid.UUID) (services.Place, error)
}

// PlaceController serves the places of the session user's library. RequireSession and RequireActiveAccount guard its
// routes.
type PlaceController struct {
	places PlaceKeeper
	logger *slog.Logger
}

// NewPlaceController creates a PlaceController.
func NewPlaceController(places PlaceKeeper, logger *slog.Logger) *PlaceController {
	return &PlaceController{places: places, logger: logger}
}

// ListPlaces answers the places of the session user in a country, or in all of them without one.
func (c *PlaceController) ListPlaces(w http.ResponseWriter, r *http.Request, params api.ListPlacesParams) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var places []services.Place
	var err error
	if params.Country == nil {
		places, err = c.places.ListAll(r.Context(), user.ID)
	} else {
		places, err = c.places.List(r.Context(), user.ID, *params.Country)
	}
	if err != nil {
		c.writeError(w, "list places", err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewPlaces(places))
}

// CreatePlace adds a place to the session user's library.
func (c *PlaceController) CreatePlace(w http.ResponseWriter, r *http.Request) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.PlaceInput
	// Without them, Go would read 0: a place without a position would land off the coast of Africa.
	if errorCode, ok := decodeJSONBody(r, &body, "country", "name", "category", "latitude", "longitude"); !ok {
		views.WriteError(w, c.logger, errorCode)
		return
	}
	input := services.NewPlace{
		Country:       body.Country,
		Name:          body.Name,
		Category:      string(body.Category),
		MustDo:        body.MustDo != nil && *body.MustDo,
		Latitude:      body.Latitude,
		Longitude:     body.Longitude,
		Address:       orEmpty(body.Address),
		City:          orEmpty(body.City),
		Website:       orEmpty(body.Website),
		Notes:         orEmpty(body.Notes),
		OSMRef:        orEmpty(body.OsmRef),
		Phone:         orEmpty(body.Phone),
		PriceCents:    body.PriceCents,
		PriceCurrency: body.PriceCurrency,
	}
	if body.PaymentMethods != nil {
		input.PaymentMethods = paymentMethodNames(*body.PaymentMethods)
	}
	place, err := c.places.Create(r.Context(), user.ID, input)
	if err != nil {
		c.writeError(w, "create place", err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusCreated, views.NewPlace(place))
}

// UpdatePlace changes some fields of one of the session user's places.
func (c *PlaceController) UpdatePlace(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.PlaceUpdate
	if errorCode, ok := decodeJSONBody(r, &body); !ok {
		views.WriteError(w, c.logger, errorCode)
		return
	}
	changes := services.PlaceChanges{
		Name:          body.Name,
		MustDo:        body.MustDo,
		Visited:       body.Visited,
		Latitude:      body.Latitude,
		Longitude:     body.Longitude,
		Address:       body.Address,
		City:          body.City,
		PriceCents:    body.PriceCents,
		PriceCurrency: body.PriceCurrency,
		Website:       body.Website,
		Notes:         body.Notes,
		Phone:         body.Phone,
	}
	if body.PaymentMethods != nil {
		methods := paymentMethodNames(*body.PaymentMethods)
		changes.PaymentMethods = &methods
	}
	if body.Category != nil {
		category := string(*body.Category)
		changes.Category = &category
	}
	place, err := c.places.Update(r.Context(), user.ID, id, changes)
	if err != nil {
		c.writeError(w, "update place", err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewPlace(place))
}

// DeletePlace deletes one of the session user's places.
func (c *PlaceController) DeletePlace(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	if err := c.places.Delete(r.Context(), user.ID, id); err != nil {
		c.writeError(w, "delete place", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// SetPlaceHours sets the hours of one of the session user's places by hand.
func (c *PlaceController) SetPlaceHours(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.PlaceWeek
	if errorCode, ok := decodeJSONBody(r, &body); !ok {
		views.WriteError(w, c.logger, errorCode)
		return
	}
	days := make([][]services.TimeRange, 0, len(body.Days))
	for _, ranges := range body.Days {
		day := make([]services.TimeRange, 0, len(ranges))
		for _, timeRange := range ranges {
			day = append(day, services.TimeRange{Opens: timeRange.Opens, Closes: timeRange.Closes})
		}
		days = append(days, day)
	}
	place, err := c.places.SetHours(r.Context(), user.ID, id, days)
	if err != nil {
		c.writeError(w, "set place hours", err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewPlace(place))
}

// DeletePlaceHours forgets the hours of one of the session user's places.
func (c *PlaceController) DeletePlaceHours(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	place, err := c.places.DeleteHours(r.Context(), user.ID, id)
	if err != nil {
		c.writeError(w, "delete place hours", err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewPlace(place))
}

func (c *PlaceController) sessionUser(w http.ResponseWriter, r *http.Request) (services.SessionUser, bool) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("place route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
	return user, ok
}

func (c *PlaceController) writeError(w http.ResponseWriter, action string, err error) {
	switch {
	case errors.Is(err, services.ErrCountryNotFound), errors.Is(err, services.ErrPlaceNotFound):
		views.WriteError(w, c.logger, api.ErrorCodeNotFound)
	case errors.Is(err, services.ErrInvalidPlace):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidPlace)
	default:
		c.logger.Error(action, "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}

// orEmpty is the text of an optional field, empty when it is missing.
func orEmpty(text *string) string {
	if text == nil {
		return ""
	}
	return *text
}

// paymentMethodNames turns the means of payment of a body into the service's names; the service checks them.
func paymentMethodNames(methods []api.PaymentMethod) []string {
	names := make([]string, 0, len(methods))
	for _, method := range methods {
		names = append(names, string(method))
	}
	return names
}
