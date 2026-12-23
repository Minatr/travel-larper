package services

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"regexp"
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

// paymentMethods are the means of payment a place may accept, as PaymentMethod in openapi.yaml, in the order they
// are kept.
var paymentMethods = []string{"card", "cash"}

// Bounds of a position, in degrees.
const (
	maxLatitude  = 90
	maxLongitude = 180
)

// minPhoneDigits is the fewest digits of a phone number: the shortest emergency numbers (112) have three.
const minPhoneDigits = 3

var (
	// currencyCodePattern is an ISO 4217 code, as the API writes it; whether the currency exists is the user's call.
	currencyCodePattern = regexp.MustCompile(`^[A-Z]{3}$`)
	// osmRefPattern is an OpenStreetMap object, as OsmRef in openapi.yaml.
	osmRefPattern = regexp.MustCompile(`^(node|way|relation)/[0-9]{1,19}$`)
	// phonePattern is a phone number as written anywhere: digits, spaces and the usual signs.
	phonePattern = regexp.MustCompile(`^\+?[0-9 ().\-/]+$`)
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
	// Address and City are found from the position when it is placed; empty when none is known.
	Address string
	City    string
	// Price is nil when none is estimated.
	Price   *Price
	Website string
	Notes   string
	// Hours is set when HoursStatus is found or manual; HoursStatus is empty when they were never looked up.
	Hours       *OpeningHours
	HoursStatus string
	// TimeZone is the IANA zone of the position, set with the hours.
	TimeZone string
	// OSMRef is the OpenStreetMap object the place was found as ("node/123"), to look its hours up; empty otherwise.
	OSMRef string
	Phone  string
	// PaymentMethods lists the means of payment accepted, card then cash; empty when not known.
	PaymentMethods []string
	// HoursCheckedOn is the day a mapper last checked the hours found in OpenStreetMap, nil when unknown.
	HoursCheckedOn *time.Time
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

// Price is an estimated price per person, in integer cents of an ISO 4217 currency: never a float for money.
type Price struct {
	Cents    int64
	Currency string
}

// NewPlace is what a user gives to add a place. Every field after Longitude is optional; PriceCents and PriceCurrency
// go together.
type NewPlace struct {
	Country       string
	Name          string
	Category      string
	MustDo        bool
	Latitude      float64
	Longitude     float64
	Address       string
	City          string
	PriceCents    *int64
	PriceCurrency *string
	Website       string
	Notes         string
	OSMRef        string
	Phone         string
	// PaymentMethods are the means of payment accepted, among paymentMethods.
	PaymentMethods []string
}

// PlaceChanges holds the fields of a place to change; nil leaves a field as it is. Latitude and Longitude go together,
// PriceCents and PriceCurrency too; an empty Address, City, Website, Notes or Phone clears it, an empty PriceCurrency
// without PriceCents clears the price, and PaymentMethods replaces the means of payment (empty: none known).
type PlaceChanges struct {
	Name           *string
	Category       *string
	MustDo         *bool
	Visited        *bool
	Latitude       *float64
	Longitude      *float64
	Address        *string
	City           *string
	PriceCents     *int64
	PriceCurrency  *string
	Website        *string
	Notes          *string
	Phone          *string
	PaymentMethods *[]string
}

// PlaceLimits bound a place's text fields, in characters, and its price, in cents (internal/config).
type PlaceLimits struct {
	Name, Address, City, Website, Notes, Phone int
	PriceCents                                 int64
}

// PlaceStore reads and writes the places of the users' libraries.
type PlaceStore interface {
	ListPlaces(ctx context.Context, arg models.ListPlacesParams) ([]models.ListPlacesRow, error)
	ListAllPlaces(ctx context.Context, userID uuid.UUID) ([]models.ListAllPlacesRow, error)
	CreatePlace(ctx context.Context, arg models.CreatePlaceParams) (models.CreatePlaceRow, error)
	UpdateOwnPlace(ctx context.Context, arg models.UpdatePlaceParams) (models.UpdatePlaceRow, bool, error)
	DeletePlace(ctx context.Context, arg models.DeletePlaceParams) (int64, error)
	GetOwnPlace(ctx context.Context, arg models.GetPlaceParams) (models.GetPlaceRow, bool, error)
	SetOwnPlaceHours(ctx context.Context, arg models.SetPlaceHoursParams) (models.SetPlaceHoursRow, bool, error)
}

// The statuses of a place's hours (places.hours_status), as HoursStatus in openapi.yaml.
const (
	hoursStatusFound      = "found"
	hoursStatusManual     = "manual"
	hoursStatusMissing    = "missing"
	hoursStatusUnreadable = "unreadable"
)

// PlaceService keeps the places of the users' libraries. A user only ever reaches their own places: someone else's
// place is reported as ErrPlaceNotFound, like an unknown one.
type PlaceService struct {
	store     PlaceStore
	catalog   CountryCatalog
	limits    PlaceLimits
	timeZones TimeZoneFinder
}

// NewPlaceService creates a PlaceService.
func NewPlaceService(
	store PlaceStore,
	catalog CountryCatalog,
	limits PlaceLimits,
	timeZones TimeZoneFinder,
) *PlaceService {
	return &PlaceService{store: store, catalog: catalog, limits: limits, timeZones: timeZones}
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
	return newPlaces(rows)
}

// ListAll returns the whole library of userID, by country then oldest first.
func (s *PlaceService) ListAll(ctx context.Context, userID uuid.UUID) ([]Place, error) {
	rows, err := s.store.ListAllPlaces(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("list all places: %w", err)
	}
	listed := make([]models.ListPlacesRow, len(rows))
	for i, row := range rows {
		listed[i] = models.ListPlacesRow(row)
	}
	return newPlaces(listed)
}

func newPlaces(rows []models.ListPlacesRow) ([]Place, error) {
	places := make([]Place, 0, len(rows))
	for _, row := range rows {
		place, err := newPlace(row)
		if err != nil {
			return nil, err
		}
		places = append(places, place)
	}
	return places, nil
}

// Create adds a place to the library of userID. Its texts are cleaned (cleanText).
func (s *PlaceService) Create(ctx context.Context, userID uuid.UUID, place NewPlace) (Place, error) {
	name, address, city := cleanText(place.Name), cleanText(place.Address), cleanText(place.City)
	website, notes, phone := cleanText(place.Website), cleanText(place.Notes), cleanText(place.Phone)
	methods, methodsOK := sortedPaymentMethods(place.PaymentMethods)
	if _, ok := s.catalog.Country(place.Country); !ok || !s.validName(name) || !validCategory(place.Category) ||
		!validPosition(place.Latitude, place.Longitude) || !s.validAddress(address, city) ||
		!s.validDetails(place, website, notes) || !s.validPhone(phone) || !methodsOK {
		return Place{}, ErrInvalidPlace
	}
	timeZone, err := s.timeZones.TimeZoneAt(place.Latitude, place.Longitude)
	if err != nil {
		return Place{}, err
	}
	row, err := s.store.CreatePlace(ctx, models.CreatePlaceParams{
		UserID:         userID,
		CountryCode:    place.Country,
		Name:           name,
		Category:       place.Category,
		MustDo:         place.MustDo,
		Longitude:      place.Longitude,
		Latitude:       place.Latitude,
		Address:        nonEmpty(address),
		City:           nonEmpty(city),
		Website:        nonEmpty(website),
		Notes:          nonEmpty(notes),
		OsmRef:         nonEmpty(place.OSMRef),
		Phone:          nonEmpty(phone),
		PaymentMethods: methods,
		// Both or neither: validOptionalPrice checked it.
		PriceCents:    place.PriceCents,
		PriceCurrency: place.PriceCurrency,
		TimeZone:      nonEmpty(timeZone),
	})
	if err != nil {
		return Place{}, fmt.Errorf("create place: %w", err)
	}
	return newPlace(models.ListPlacesRow(row))
}

// Update changes the fields set in `changes` on the place `id` of userID.
func (s *PlaceService) Update(ctx context.Context, userID, id uuid.UUID, changes PlaceChanges) (Place, error) {
	params, err := s.updateParams(userID, id, changes)
	if err != nil {
		return Place{}, err
	}
	if changes.Latitude != nil {
		// Moved: its time zone may change too (a pin set right across a border). None found keeps the old one.
		timeZone, err := s.timeZones.TimeZoneAt(*changes.Latitude, *changes.Longitude)
		if err != nil {
			return Place{}, err
		}
		params.TimeZone = nonEmpty(timeZone)
	}
	row, found, err := s.store.UpdateOwnPlace(ctx, params)
	if err != nil {
		return Place{}, fmt.Errorf("update place: %w", err)
	}
	if !found {
		return Place{}, ErrPlaceNotFound
	}
	return newPlace(models.ListPlacesRow(row))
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

// SetHours sets the opening hours of the place `id` of userID by hand, Monday first: a lookup never replaces them. A
// place saved before time zones were kept gets its own now.
func (s *PlaceService) SetHours(ctx context.Context, userID, id uuid.UUID, days [][]TimeRange) (Place, error) {
	hours, ok := validHours(days)
	if !ok {
		return Place{}, ErrInvalidPlace
	}
	row, found, err := s.store.GetOwnPlace(ctx, models.GetPlaceParams{ID: id, UserID: userID})
	if err != nil {
		return Place{}, fmt.Errorf("set hours: %w", err)
	}
	if !found {
		return Place{}, ErrPlaceNotFound
	}
	timeZone := orEmpty(row.TimeZone)
	if timeZone == "" {
		if timeZone, err = s.timeZones.TimeZoneAt(row.Latitude, row.Longitude); err != nil {
			return Place{}, err
		}
	}
	encoded, err := json.Marshal(hours)
	if err != nil {
		return Place{}, fmt.Errorf("encode hours: %w", err)
	}
	status := hoursStatusManual
	return s.saveHours(ctx, models.SetPlaceHoursParams{
		ID: id, UserID: userID, Hours: encoded, HoursStatus: &status, TimeZone: nonEmpty(timeZone),
	})
}

// DeleteHours forgets the opening hours of the place `id` of userID, found or set by hand, so that a lookup can find
// them again.
func (s *PlaceService) DeleteHours(ctx context.Context, userID, id uuid.UUID) (Place, error) {
	return s.saveHours(ctx, models.SetPlaceHoursParams{ID: id, UserID: userID})
}

func (s *PlaceService) saveHours(ctx context.Context, params models.SetPlaceHoursParams) (Place, error) {
	row, found, err := s.store.SetOwnPlaceHours(ctx, params)
	if err != nil {
		return Place{}, fmt.Errorf("save hours: %w", err)
	}
	if !found {
		return Place{}, ErrPlaceNotFound
	}
	return newPlace(models.ListPlacesRow(row))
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
		name := cleanText(*changes.Name)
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
	// An address without its town, or the reverse, would describe two places.
	if (changes.Address == nil) != (changes.City == nil) {
		return models.UpdatePlaceParams{}, ErrInvalidPlace
	}
	if changes.Address != nil {
		// Empty, not nil: the query clears an empty one.
		address, city := cleanText(*changes.Address), cleanText(*changes.City)
		if !s.validAddress(address, city) {
			return models.UpdatePlaceParams{}, ErrInvalidPlace
		}
		params.Address, params.City = &address, &city
	}
	return s.detailParams(params, changes)
}

// detailParams adds the price, website and notes of the changes to params, or returns ErrInvalidPlace.
func (s *PlaceService) detailParams(
	params models.UpdatePlaceParams,
	changes PlaceChanges,
) (models.UpdatePlaceParams, error) {
	switch {
	case changes.PriceCents == nil && changes.PriceCurrency == nil:
	case changes.PriceCents == nil && *changes.PriceCurrency == "":
		// Cleared: the query reads the empty currency.
		params.PriceCurrency = changes.PriceCurrency
	case changes.PriceCents != nil && changes.PriceCurrency != nil &&
		s.validPrice(Price{Cents: *changes.PriceCents, Currency: *changes.PriceCurrency}):
		params.PriceCents, params.PriceCurrency = changes.PriceCents, changes.PriceCurrency
	default:
		// An amount without its currency, or the reverse, or out of bounds.
		return models.UpdatePlaceParams{}, ErrInvalidPlace
	}
	if changes.Website != nil {
		website := cleanText(*changes.Website)
		if !s.validWebsite(website) {
			return models.UpdatePlaceParams{}, ErrInvalidPlace
		}
		params.Website = &website
	}
	if changes.Notes != nil {
		notes := cleanText(*changes.Notes)
		if !s.validNotes(notes) {
			return models.UpdatePlaceParams{}, ErrInvalidPlace
		}
		params.Notes = &notes
	}
	if changes.Phone != nil {
		phone := cleanText(*changes.Phone)
		if !s.validPhone(phone) {
			return models.UpdatePlaceParams{}, ErrInvalidPlace
		}
		params.Phone = &phone
	}
	if changes.PaymentMethods != nil {
		methods, ok := sortedPaymentMethods(*changes.PaymentMethods)
		if !ok {
			return models.UpdatePlaceParams{}, ErrInvalidPlace
		}
		params.PaymentMethods = methods
	}
	return params, nil
}

// cleanText trims a text and removes its NUL characters, which PostgreSQL refuses in a text: removed rather than
// refused, as in the notes, since nobody types one on purpose.
func cleanText(text string) string {
	return strings.TrimSpace(strings.ReplaceAll(text, nulCharacter, ""))
}

// validName checks a cleaned name. Characters, not bytes: an accent or an emoji counts as one.
func (s *PlaceService) validName(name string) bool {
	return name != "" && utf8.RuneCountInString(name) <= s.limits.Name
}

// validAddress checks a cleaned address and town, which may be empty.
func (s *PlaceService) validAddress(address, city string) bool {
	return utf8.RuneCountInString(address) <= s.limits.Address && utf8.RuneCountInString(city) <= s.limits.City
}

// validDetails checks the optional details of a new place, its website and notes cleaned.
func (s *PlaceService) validDetails(place NewPlace, website, notes string) bool {
	return s.validOptionalPrice(place.PriceCents, place.PriceCurrency) && s.validWebsite(website) &&
		s.validNotes(notes) && (place.OSMRef == "" || osmRefPattern.MatchString(place.OSMRef))
}

// validPhone checks a cleaned phone number, which may be empty.
func (s *PlaceService) validPhone(phone string) bool {
	if phone == "" {
		return true
	}
	// ASCII once the pattern matches: bytes are characters.
	return utf8.RuneCountInString(phone) <= s.limits.Phone && phonePattern.MatchString(phone) &&
		len(phone)-len(strings.Map(dropDigit, phone)) >= minPhoneDigits
}

// dropDigit removes the digits of a text, in strings.Map.
func dropDigit(r rune) rune {
	if r >= '0' && r <= '9' {
		return -1
	}
	return r
}

// sortedPaymentMethods returns the means of payment in their order, each once, never nil (an empty list clears
// them); false for an unknown one.
func sortedPaymentMethods(methods []string) ([]string, bool) {
	sorted := []string{}
	for _, method := range paymentMethods {
		if slices.Contains(methods, method) {
			sorted = append(sorted, method)
		}
	}
	for _, method := range methods {
		if !slices.Contains(paymentMethods, method) {
			return nil, false
		}
	}
	return sorted, true
}

// validOptionalPrice checks a price that may be missing, but not half missing.
func (s *PlaceService) validOptionalPrice(cents *int64, currency *string) bool {
	if cents == nil || currency == nil {
		return cents == nil && currency == nil
	}
	return s.validPrice(Price{Cents: *cents, Currency: *currency})
}

// validPrice checks an amount, from free (0) to the limit, and the shape of its currency.
func (s *PlaceService) validPrice(price Price) bool {
	return price.Cents >= 0 && price.Cents <= s.limits.PriceCents && currencyCodePattern.MatchString(price.Currency)
}

// validWebsite checks a cleaned website, which may be empty.
func (s *PlaceService) validWebsite(website string) bool {
	return website == "" || validWebLink(website, s.limits.Website)
}

// validWebLink checks a link to open from a place's sheet: http or https only, since a javascript: link would run in
// the app.
func validWebLink(link string, maxLength int) bool {
	if utf8.RuneCountInString(link) > maxLength {
		return false
	}
	parsed, err := url.Parse(link)
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Host != ""
}

// validNotes checks cleaned notes, which may be empty.
func (s *PlaceService) validNotes(notes string) bool {
	return utf8.RuneCountInString(notes) <= s.limits.Notes
}

// nonEmpty is nil for an empty text: the database keeps no empty address (NULL instead).
func nonEmpty(text string) *string {
	if text == "" {
		return nil
	}
	return &text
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
func newPlace(row models.ListPlacesRow) (Place, error) {
	place := Place{
		ID:             row.ID,
		Country:        row.CountryCode,
		Name:           row.Name,
		Category:       row.Category,
		MustDo:         row.MustDo,
		Visited:        row.Visited,
		Latitude:       row.Latitude,
		Longitude:      row.Longitude,
		Address:        orEmpty(row.Address),
		City:           orEmpty(row.City),
		Website:        orEmpty(row.Website),
		Notes:          orEmpty(row.Notes),
		HoursStatus:    orEmpty(row.HoursStatus),
		TimeZone:       orEmpty(row.TimeZone),
		OSMRef:         orEmpty(row.OsmRef),
		Phone:          orEmpty(row.Phone),
		PaymentMethods: row.PaymentMethods,
		HoursCheckedOn: row.HoursCheckedOn,
		CreatedAt:      row.CreatedAt,
		UpdatedAt:      row.UpdatedAt,
	}
	// The database checks that both or neither are set.
	if row.PriceCents != nil && row.PriceCurrency != nil {
		place.Price = &Price{Cents: *row.PriceCents, Currency: *row.PriceCurrency}
	}
	if len(row.Hours) > 0 {
		var hours OpeningHours
		if err := json.Unmarshal(row.Hours, &hours); err != nil {
			return Place{}, fmt.Errorf("read hours of place %s: %w", row.ID, err)
		}
		place.Hours = &hours
	}
	return place, nil
}

// orEmpty is the text of a nullable column, empty for NULL.
func orEmpty(text *string) string {
	if text == nil {
		return ""
	}
	return *text
}
