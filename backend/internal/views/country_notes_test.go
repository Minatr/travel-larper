package views

import (
	"testing"
	"time"

	"github.com/Minatr/travel-larper/backend/internal/services"
)

func TestNewCountryNote(t *testing.T) {
	local := time.Date(2026, 11, 30, 7, 0, 0, 0, time.FixedZone("Toronto", -5*60*60))

	view := NewCountryNote(services.CountryNote{Text: "Navigo", UpdatedAt: &local})
	if view.Note != "Navigo" || view.UpdatedAt == nil || view.UpdatedAt.Location() != time.UTC ||
		!view.UpdatedAt.Equal(local) {
		t.Fatalf("view = %+v, want the note and its date in UTC", view)
	}

	if empty := NewCountryNote(services.CountryNote{}); empty.Note != "" || empty.UpdatedAt != nil {
		t.Fatalf("view = %+v, want an empty note without a date", empty)
	}
}
