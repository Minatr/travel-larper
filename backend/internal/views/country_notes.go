package views

import (
	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// NewCountryNote builds the view of a user's note on a country, for that user only.
func NewCountryNote(note services.CountryNote) api.CountryNote {
	view := api.CountryNote{Note: note.Text}
	if note.UpdatedAt != nil {
		updatedAt := note.UpdatedAt.UTC()
		view.UpdatedAt = &updatedAt
	}
	return view
}
