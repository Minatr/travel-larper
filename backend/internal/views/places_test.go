package views

import (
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

func TestNewPlacesWithoutPlaces(t *testing.T) {
	if views := NewPlaces(nil); views == nil || len(views) != 0 {
		t.Fatalf("NewPlaces(nil) = %#v, want an empty list (JSON [] rather than null)", views)
	}
}
