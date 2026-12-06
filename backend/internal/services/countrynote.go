package services

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// nulCharacter is the character PostgreSQL refuses in a text.
const nulCharacter = "\x00"

// CountryNoteStore reads and writes the users' notes on countries.
type CountryNoteStore interface {
	FindCountryNote(ctx context.Context, userID uuid.UUID, countryCode string) (models.GetCountryNoteRow, bool, error)
	UpsertCountryNote(ctx context.Context, arg models.UpsertCountryNoteParams) (models.UpsertCountryNoteRow, error)
	DeleteCountryNote(ctx context.Context, arg models.DeleteCountryNoteParams) error
}

// CountryNote is a user's private note on a country. UpdatedAt is nil when there is no note.
type CountryNote struct {
	Text      string
	UpdatedAt *time.Time
}

// CountryNoteService keeps the users' private notes on the countries of the globe.
type CountryNoteService struct {
	store     CountryNoteStore
	catalog   CountryCatalog
	maxLength int
}

// NewCountryNoteService creates a CountryNoteService; a note holds maxLength characters at most.
func NewCountryNoteService(store CountryNoteStore, catalog CountryCatalog, maxLength int) *CountryNoteService {
	return &CountryNoteService{store: store, catalog: catalog, maxLength: maxLength}
}

// Find returns the note of userID on the country `code`, empty when there is none.
func (s *CountryNoteService) Find(ctx context.Context, userID uuid.UUID, code string) (CountryNote, error) {
	if _, ok := s.catalog.Country(code); !ok {
		return CountryNote{}, ErrCountryNotFound
	}
	row, found, err := s.store.FindCountryNote(ctx, userID, code)
	if err != nil {
		return CountryNote{}, fmt.Errorf("find country note: %w", err)
	}
	if !found {
		return CountryNote{}, nil
	}
	return CountryNote{Text: row.Note, UpdatedAt: &row.UpdatedAt}, nil
}

// Save replaces the note of userID on the country `code`. A blank note is deleted: nothing is kept for it.
func (s *CountryNoteService) Save(ctx context.Context, userID uuid.UUID, code, text string) (CountryNote, error) {
	if _, ok := s.catalog.Country(code); !ok {
		return CountryNote{}, ErrCountryNotFound
	}
	// PostgreSQL refuses the NUL character in a text: removed rather than refused, nobody types it on purpose.
	text = strings.ReplaceAll(text, nulCharacter, "")
	// Characters, not bytes: an accent or an emoji counts as one.
	if utf8.RuneCountInString(text) > s.maxLength {
		return CountryNote{}, ErrNoteTooLong
	}
	if strings.TrimSpace(text) == "" {
		params := models.DeleteCountryNoteParams{UserID: userID, CountryCode: code}
		if err := s.store.DeleteCountryNote(ctx, params); err != nil {
			return CountryNote{}, fmt.Errorf("delete country note: %w", err)
		}
		return CountryNote{}, nil
	}
	row, err := s.store.UpsertCountryNote(
		ctx,
		models.UpsertCountryNoteParams{UserID: userID, CountryCode: code, Note: text},
	)
	if err != nil {
		return CountryNote{}, fmt.Errorf("save country note: %w", err)
	}
	return CountryNote{Text: row.Note, UpdatedAt: &row.UpdatedAt}, nil
}
