package views

import (
	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// NewPlace builds the view of a place, for its owner only.
func NewPlace(place services.Place) api.Place {
	return api.Place{
		Id:        place.ID,
		Country:   place.Country,
		Name:      place.Name,
		Category:  api.PlaceCategory(place.Category),
		MustDo:    place.MustDo,
		Visited:   place.Visited,
		Latitude:  place.Latitude,
		Longitude: place.Longitude,
		CreatedAt: place.CreatedAt.UTC(),
		UpdatedAt: place.UpdatedAt.UTC(),
	}
}

// NewPlaces builds the view of a list of places: an empty list rather than null when there is none.
func NewPlaces(places []services.Place) []api.Place {
	views := make([]api.Place, 0, len(places))
	for _, place := range places {
		views = append(views, NewPlace(place))
	}
	return views
}
