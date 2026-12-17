package views

import (
	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// NewPlace builds the view of a place, for its owner only: without an address or a town when none is known.
func NewPlace(place services.Place) api.Place {
	view := api.Place{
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
	if place.Address != "" {
		view.Address = &place.Address
	}
	if place.City != "" {
		view.City = &place.City
	}
	addPlaceDetails(&view, place)
	return view
}

// addPlaceDetails adds the details that are set: price, website, notes and hours. The OpenStreetMap reference stays
// on the server.
func addPlaceDetails(view *api.Place, place services.Place) {
	if place.Price != nil {
		view.PriceCents, view.PriceCurrency = &place.Price.Cents, &place.Price.Currency
	}
	if place.Website != "" {
		view.Website = &place.Website
	}
	if place.Notes != "" {
		view.Notes = &place.Notes
	}
	if place.HoursStatus != "" {
		status := api.HoursStatus(place.HoursStatus)
		view.HoursStatus = &status
	}
	if place.Hours != nil {
		hours := newPlaceHours(*place.Hours)
		view.Hours = &hours
	}
	if place.TimeZone != "" {
		view.TimeZone = &place.TimeZone
	}
}

// newPlaceHours builds the view of a week: a closed day is [], not null.
func newPlaceHours(hours services.OpeningHours) api.PlaceHours {
	days := make([][]api.TimeRange, 0, len(hours.Days))
	for _, ranges := range hours.Days {
		day := make([]api.TimeRange, 0, len(ranges))
		for _, timeRange := range ranges {
			day = append(day, api.TimeRange{Opens: timeRange.Opens, Closes: timeRange.Closes})
		}
		days = append(days, day)
	}
	return api.PlaceHours{Days: days}
}

// NewPlaces builds the view of a list of places: an empty list rather than null when there is none.
func NewPlaces(places []services.Place) []api.Place {
	views := make([]api.Place, 0, len(places))
	for _, place := range places {
		views = append(views, NewPlace(place))
	}
	return views
}

// NewHoursLookup builds the answer of a lookup of hours: the place, and the website offered when there is one.
func NewHoursLookup(lookup services.HoursLookup) api.HoursLookup {
	view := api.HoursLookup{Place: NewPlace(lookup.Place)}
	if lookup.Website != "" {
		view.Website = &lookup.Website
	}
	return view
}
