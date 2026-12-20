package views

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

func TestNewPlace(t *testing.T) {
	local := time.Date(2026, 12, 1, 7, 0, 0, 0, time.FixedZone("Toronto", -5*60*60))
	place := services.Place{
		ID:        uuid.New(),
		Country:   "FR",
		Name:      "Fourvière",
		Category:  "visit",
		MustDo:    true,
		Visited:   true,
		Latitude:  45.7623,
		Longitude: 4.8227,
		CreatedAt: local,
		UpdatedAt: local,
	}

	view := NewPlace(place)

	if view.Id != place.ID || view.Country != "FR" || view.Name != "Fourvière" ||
		view.Category != api.PlaceCategoryVisit || !view.MustDo || !view.Visited ||
		view.Latitude != place.Latitude || view.Longitude != place.Longitude {
		t.Fatalf("view = %+v, want the place's fields", view)
	}
	if view.CreatedAt.Location() != time.UTC || !view.CreatedAt.Equal(local) || view.UpdatedAt.Location() != time.UTC {
		t.Fatalf("dates = %v, %v; want them in UTC", view.CreatedAt, view.UpdatedAt)
	}
}

func TestNewPlaceWithDetails(t *testing.T) {
	hours := services.OpeningHours{Days: &services.Week{}}
	for day := range hours.Days {
		hours.Days[day] = []services.TimeRange{}
	}
	hours.Days[0] = []services.TimeRange{{Opens: "09:00", Closes: "18:00"}}
	place := services.Place{
		ID: uuid.New(), Country: "FR", Name: "Louvre", Category: "visit",
		Price:   &services.Price{Cents: 2200, Currency: "EUR"},
		Website: "https://www.louvre.fr", Notes: "Book a slot",
		Hours: &hours, HoursStatus: "found", TimeZone: "Europe/Paris", OSMRef: "way/24237451",
	}

	encoded, err := json.Marshal(NewPlace(place))
	if err != nil {
		t.Fatalf("json.Marshal() error = %v", err)
	}

	for _, want := range []string{
		`"priceCents":2200`, `"priceCurrency":"EUR"`, `"website":"https://www.louvre.fr"`, `"notes":"Book a slot"`,
		`"hoursStatus":"found"`, `"timeZone":"Europe/Paris"`,
		`"hours":{"days":[[{"closes":"18:00","opens":"09:00"}],[],[],[],[],[],[]]}`,
	} {
		if !strings.Contains(string(encoded), want) {
			t.Fatalf("view = %s, want %s", encoded, want)
		}
	}
	// The OpenStreetMap reference stays on the server.
	if strings.Contains(string(encoded), "way/24237451") {
		t.Fatalf("view = %s, want no OpenStreetMap reference", encoded)
	}
}

func TestNewPlaceWithSeasons(t *testing.T) {
	var closed services.Week
	for day := range closed {
		closed[day] = []services.TimeRange{}
	}
	open := closed
	open[1] = []services.TimeRange{{Opens: "14:00", Closes: "18:00"}}
	place := services.Place{ID: uuid.New(), Hours: &services.OpeningHours{Seasons: []services.Season{
		{FromMonth: 10, ToMonth: 5, Days: open}, {FromMonth: 6, ToMonth: 9, Days: closed},
	}}}

	encoded, err := json.Marshal(NewPlace(place))

	want := `"hours":{"seasons":[{"days":[[],[{"closes":"18:00","opens":"14:00"}],[],[],[],[],[]],"fromMonth":10,` +
		`"toMonth":5},{"days":[[],[],[],[],[],[],[]],"fromMonth":6,"toMonth":9}]}`
	if err != nil || !strings.Contains(string(encoded), want) {
		t.Fatalf("view = %s, %v; want %s", encoded, err, want)
	}
}

func TestNewPlaceWithoutDetails(t *testing.T) {
	view := NewPlace(services.Place{ID: uuid.New(), Country: "FR", Name: "Parc", Category: "nature"})

	if view.PriceCents != nil || view.PriceCurrency != nil || view.Website != nil || view.Notes != nil ||
		view.Hours != nil || view.HoursStatus != nil || view.TimeZone != nil {
		t.Fatalf("view = %+v, want no detail at all rather than empty ones", view)
	}
}

func TestNewPlacesWithoutPlaces(t *testing.T) {
	if views := NewPlaces(nil); views == nil || len(views) != 0 {
		t.Fatalf("NewPlaces(nil) = %#v, want an empty list (JSON [] rather than null)", views)
	}
}
