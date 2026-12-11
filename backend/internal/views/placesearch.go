package views

import (
	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// NewFoundPlaces builds the view of the places found: an empty list rather than null when there is none.
func NewFoundPlaces(places []services.FoundPlace) []api.FoundPlace {
	views := make([]api.FoundPlace, 0, len(places))
	for _, place := range places {
		view := api.FoundPlace{
			Name:      place.Name,
			Latitude:  place.Latitude,
			Longitude: place.Longitude,
			Country:   place.Country,
		}
		if place.Address != "" {
			view.Address = &place.Address
		}
		if place.Category != "" {
			category := api.PlaceCategory(place.Category)
			view.Category = &category
		}
		views = append(views, view)
	}
	return views
}

// NewPlaceAddress builds the view of the address of a point, without a label or a town when none is known.
func NewPlaceAddress(address services.FoundAddress) api.PlaceAddress {
	var view api.PlaceAddress
	if address.Label != "" {
		view.Label = &address.Label
	}
	if address.City != "" {
		view.City = &address.City
	}
	return view
}
