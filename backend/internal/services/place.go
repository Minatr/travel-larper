package services

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// placeCategories are the kinds of place, as PlaceCategory in openapi.yaml. The list grows over time: a new category
// needs no migration, but renaming or removing one means reclassifying the places that use it.
var placeCategories = []string{"visit", "nature", "food", "nightlife", "shopping", "lodging", "other"}

// Bounds of a position, in degrees.
const (
	maxLatitude  = 90
	maxLongitude = 180
)

// Place is a place of a user's library.
type Place struct {
	ID uuid.UUID
	// Country is the map the place is on: a distant territory keeps its country's code.
	Country   string
	Name      string
	Category  string
	MustDo    bool
	Visited   bool
	Latitude  float64
	Longitude float64
	CreatedAt time.Time
	UpdatedAt time.Time
}

// NewPlace is what a user gives to add a place.
type NewPlace struct {
	Country   string
	Name      string
	Category  string
	MustDo    bool
	Latitude  float64
	Longitude float64
}

// PlaceChanges holds the fields of a place to change; nil leaves a field as it is. Latitude and Longitude go together.
type PlaceChanges struct {
	Name      *string
	Category  *string
	MustDo    *bool
	Visited   *bool
	Latitude  *float64
	Longitude *float64
}

// PlaceStore reads and writes the places of the users' libraries.
type PlaceStore interface {
	ListPlaces(ctx context.Context, arg models.ListPlacesParams) ([]models.ListPlacesRow, error)
	CreatePlace(ctx context.Context, arg models.CreatePlaceParams) (models.CreatePlaceRow, error)
	UpdateOwnPlace(ctx context.Context, arg models.UpdatePlaceParams) (models.UpdatePlaceRow, bool, error)
	DeletePlace(ctx context.Context, arg models.DeletePlaceParams) (int64, error)
}

// PlaceService keeps the places of the users' libraries. A user only ever reaches their own places: someone else's
// place is reported as ErrPlaceNotFound, like an unknown one.
type PlaceService struct {
	store         PlaceStore
	catalog       CountryCatalog
	maxNameLength int
}

// NewPlaceService creates a PlaceService; a place's name holds maxNameLength characters at most.
func NewPlaceService(store PlaceStore, catalog CountryCatalog, maxNameLength int) *PlaceService {
	return &PlaceService{store: store, catalog: catalog, maxNameLength: maxNameLength}
}

// List returns the places of userID in the country `code`, oldest first.
func (s *PlaceService) List(ctx context.Context, userID uuid.UUID, code string) ([]Place, error) {
	if _, ok := s.catalog.Country(code); !ok {
		return nil, ErrCountryNotFound
	}
	rows, err := s.store.ListPlaces(ctx, models.ListPlacesParams{UserID: userID, CountryCode: code})
	if err != nil {
		return nil, fmt.Errorf("list places: %w", err)
	}
	places := make([]Place, 0, len(rows))
	for _, row := range rows {
		places = append(places, newPlace(row))
	}
	return places, nil
}

// Create adds a place to the library of userID. Its name is cleaned (cleanName).
func (s *PlaceService) Create(ctx context.Context, userID uuid.UUID, place NewPlace) (Place, error) {
	name := cleanName(place.Name)
	if _, ok := s.catalog.Country(place.Country); !ok || !s.validName(name) || !validCategory(place.Category) ||
		!validPosition(place.Latitude, place.Longitude) {
		return Place{}, ErrInvalidPlace
	}
	row, err := s.store.CreatePlace(ctx, models.CreatePlaceParams{
		UserID:      userID,
		CountryCode: place.Country,
		Name:        name,
		Category:    place.Category,
		MustDo:      place.MustDo,
		Longitude:   place.Longitude,
		Latitude:    place.Latitude,
	})
	if err != nil {
		return Place{}, fmt.Errorf("create place: %w", err)
	}
	return newPlace(models.ListPlacesRow(row)), nil
}

// Update changes the fields set in `changes` on the place `id` of userID.
func (s *PlaceService) Update(ctx context.Context, userID, id uuid.UUID, changes PlaceChanges) (Place, error) {
	params, err := s.updateParams(userID, id, changes)
	if err != nil {
		return Place{}, err
	}
	row, found, err := s.store.UpdateOwnPlace(ctx, params)
	if err != nil {
		return Place{}, fmt.Errorf("update place: %w", err)
	}
	if !found {
		return Place{}, ErrPlaceNotFound
	}
	return newPlace(models.ListPlacesRow(row)), nil
}

// Delete removes the place `id` from the library of userID.
func (s *PlaceService) Delete(ctx context.Context, userID, id uuid.UUID) error {
	deleted, err := s.store.DeletePlace(ctx, models.DeletePlaceParams{ID: id, UserID: userID})
	if err != nil {
		return fmt.Errorf("delete place: %w", err)
	}
	if deleted == 0 {
		return ErrPlaceNotFound
	}
	return nil
}

// updateParams checks the changes and turns them into the query's arguments, or returns ErrInvalidPlace.
func (s *PlaceService) updateParams(userID, id uuid.UUID, changes PlaceChanges) (models.UpdatePlaceParams, error) {
	params := models.UpdatePlaceParams{
		ID:        id,
		UserID:    userID,
		Category:  changes.Category,
		MustDo:    changes.MustDo,
		Visited:   changes.Visited,
		Latitude:  changes.Latitude,
		Longitude: changes.Longitude,
	}
	if changes.Name != nil {
		name := cleanName(*changes.Name)
		if !s.validName(name) {
			return models.UpdatePlaceParams{}, ErrInvalidPlace
		}
		params.Name = &name
	}
	if changes.Category != nil && !validCategory(*changes.Category) {
		return models.UpdatePlaceParams{}, ErrInvalidPlace
	}
	// Half a position would move the place along a meridian or a parallel only.
	if (changes.Latitude == nil) != (changes.Longitude == nil) {
		return models.UpdatePlaceParams{}, ErrInvalidPlace
	}
	if changes.Latitude != nil && !validPosition(*changes.Latitude, *changes.Longitude) {
		return models.UpdatePlaceParams{}, ErrInvalidPlace
	}
	return params, nil
}

// cleanName trims a name and removes its NUL characters, which PostgreSQL refuses in a text: removed rather than
// refused, as in the notes, since nobody types one on purpose.
func cleanName(name string) string {
	return strings.TrimSpace(strings.ReplaceAll(name, nulCharacter, ""))
}

// validName checks a cleaned name. Characters, not bytes: an accent or an emoji counts as one.
func (s *PlaceService) validName(name string) bool {
	return name != "" && utf8.RuneCountInString(name) <= s.maxNameLength
}

func validCategory(category string) bool {
	return slices.Contains(placeCategories, category)
}

// validPosition is false for NaN too: every comparison with NaN is false.
func validPosition(latitude, longitude float64) bool {
	return latitude >= -maxLatitude && latitude <= maxLatitude &&
		longitude >= -maxLongitude && longitude <= maxLongitude
}

// newPlace converts a row: the queries all return the same columns, so the other row types convert to this one.
func newPlace(row models.ListPlacesRow) Place {
	return Place{
		ID:        row.ID,
		Country:   row.CountryCode,
		Name:      row.Name,
		Category:  row.Category,
		MustDo:    row.MustDo,
		Visited:   row.Visited,
		Latitude:  row.Latitude,
		Longitude: row.Longitude,
		CreatedAt: row.CreatedAt,
		UpdatedAt: row.UpdatedAt,
	}
}
