package views

import (
	openapi_types "github.com/oapi-codegen/runtime/types"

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

// addPlaceDetails adds the details that are set: price, website, notes, phone and hours; the means of payment always,
// an empty list when none is known. The OpenStreetMap reference stays on the server.
func addPlaceDetails(view *api.Place, place services.Place) {
	view.PaymentMethods = newPaymentMethods(place.PaymentMethods)
	if place.Phone != "" {
		view.Phone = &place.Phone
	}
	if place.HoursCheckedOn != nil {
		view.HoursCheckedOn = &openapi_types.Date{Time: *place.HoursCheckedOn}
	}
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

// newPlaceHours builds the view of a place's hours: its week, or its seasons.
func newPlaceHours(hours services.OpeningHours) api.PlaceHours {
	if hours.Days != nil {
		week := newWeek(*hours.Days)
		return api.PlaceHours{Days: &week}
	}
	seasons := make([]api.HoursSeason, 0, len(hours.Seasons))
	for _, season := range hours.Seasons {
		seasons = append(seasons, api.HoursSeason{
			FromMonth: season.FromMonth,
			ToMonth:   season.ToMonth,
			Days:      newWeek(season.Days),
		})
	}
	return api.PlaceHours{Seasons: &seasons}
}

// newWeek builds the view of a week: a closed day is [], not null.
func newWeek(week services.Week) api.Week {
	days := make(api.Week, 0, len(week))
	for _, ranges := range week {
		day := make([]api.TimeRange, 0, len(ranges))
		for _, timeRange := range ranges {
			day = append(day, api.TimeRange{Opens: timeRange.Opens, Closes: timeRange.Closes})
		}
		days = append(days, day)
	}
	return days
}

// NewPlaces builds the view of a list of places: an empty list rather than null when there is none.
func NewPlaces(places []services.Place) []api.Place {
	views := make([]api.Place, 0, len(places))
	for _, place := range places {
		views = append(views, NewPlace(place))
	}
	return views
}

// NewOSMInfo builds what OpenStreetMap tells of a place about to be added: each detail only when known.
func NewOSMInfo(info services.OSMInfo) api.OsmInfo {
	view := api.OsmInfo{PaymentMethods: newPaymentMethods(info.PaymentMethods)}
	if info.Website != "" {
		view.Website = &info.Website
	}
	if info.Phone != "" {
		view.Phone = &info.Phone
	}
	if info.Free {
		view.Free = &info.Free
	}
	return view
}

// newPaymentMethods builds a list of means of payment: [] rather than null when none is known.
func newPaymentMethods(methods []string) []api.PaymentMethod {
	view := make([]api.PaymentMethod, 0, len(methods))
	for _, method := range methods {
		view = append(view, api.PaymentMethod(method))
	}
	return view
}
