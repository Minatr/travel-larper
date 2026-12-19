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
		if place.OSMRef != "" {
			view.OsmRef = &place.OSMRef
		}
		if place.IsAddress {
			view.IsAddress = &place.IsAddress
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

// NewLinkedPlace builds the view of the place of a Google Maps link, without what is not known.
func NewLinkedPlace(place services.LinkedPlace) api.LinkedPlace {
	view := api.LinkedPlace{Latitude: place.Latitude, Longitude: place.Longitude}
	if place.Name != "" {
		view.Name = &place.Name
	}
	if place.Address != "" {
		view.Address = &place.Address
	}
	if place.Country != "" {
		view.Country = &place.Country
	}
	if place.Category != "" {
		category := api.PlaceCategory(place.Category)
		view.Category = &category
	}
	return view
}
