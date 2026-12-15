package services

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// photonHouseLayer is Photon's layer of the points that have a postal address (a number in a street).
const photonHouseLayer = "house"

// Place search errors.
var (
	// ErrInvalidSearch is a query too short or too long, a position out of range or a language the app lacks.
	ErrInvalidSearch = errors.New("invalid place search")
	// ErrSearchUnavailable is Photon failing, busy or pausing us, with nothing cached to answer instead.
	ErrSearchUnavailable = errors.New("place search unavailable")
	// ErrSearchDailyLimit is an account that used up its calls to Photon over the last 24 hours.
	ErrSearchDailyLimit = errors.New("place search daily limit reached")
)

// PhotonSource finds places of OpenStreetMap, and the address of a point (external.Photon).
type PhotonSource interface {
	Search(ctx context.Context, query string, near external.Position, language string, limit int) (
		[]external.PhotonPlace,
		error,
	)
	Reverse(ctx context.Context, at external.Position, language string, filter external.ReverseFilter) (
		[]external.PhotonPlace,
		error,
	)
}

// APICallCounter counts the calls an account made to a service, for its daily limit.
type APICallCounter interface {
	CountUserAPICallsSince(ctx context.Context, arg models.CountUserAPICallsSinceParams) (int64, error)
}

// FoundPlace is a place found in OpenStreetMap, not saved yet. Address and Category are empty when unknown.
type FoundPlace struct {
	Name      string
	Address   string
	Latitude  float64
	Longitude float64
	// Country is OpenStreetMap's ISO code, upper case: a distant territory may have its own (GP for Guadeloupe).
	Country  string
	Category string
}

// FoundAddress is the approximate address of a point: Label for its sheet ("12 Rue Mercière, Lyon"), City alone for
// the lists. Both empty when nothing is known there (at sea); City may be empty alone (a peak).
type FoundAddress struct {
	Label string
	City  string
}

// PlaceSearchLimits are the bounds of the search (internal/config).
type PlaceSearchLimits struct {
	MinQueryLength, MaxQueryLength int
	MaxResults                     int
	// DailyLimit caps the calls to Photon of one account over DailyWindow; the answers of the cache do not count.
	DailyLimit  int
	DailyWindow time.Duration
	// AreaDecimals and AddressDecimals round a position in the cache keys of a search and of an address.
	AreaDecimals, AddressDecimals int
	// HouseRadiusKm is how near a postal address must be to stand for a point's; past it, the nearest place does.
	HouseRadiusKm float64
}

// PlaceSearchCaching sets how long the answers of Photon are kept, and how many.
type PlaceSearchCaching struct {
	SearchTTL, AddressTTL time.Duration
	// StaleTTL is how long an expired answer is still served when Photon fails.
	StaleTTL   time.Duration
	MaxEntries int
}

// PlaceSearchService finds new places by name or address, and the address of a point, through Photon. Every answer
// goes through a cache; every call to Photon, and every answer of the cache instead, is counted for the account.
type PlaceSearchService struct {
	photon    PhotonSource
	calls     APICallSink
	counter   APICallCounter
	limits    PlaceSearchLimits
	logger    *slog.Logger
	searches  *sourceCache[[]FoundPlace]
	addresses *sourceCache[FoundAddress]
	now       func() time.Time
}

// NewPlaceSearchService creates a PlaceSearchService.
func NewPlaceSearchService(
	photon PhotonSource,
	calls APICallSink,
	counter APICallCounter,
	limits PlaceSearchLimits,
	caching PlaceSearchCaching,
	logger *slog.Logger,
) *PlaceSearchService {
	return &PlaceSearchService{
		photon:  photon,
		calls:   calls,
		counter: counter,
		limits:  limits,
		logger:  logger,
		searches: newSourceCache[[]FoundPlace](caching.SearchTTL, caching.StaleTTL, time.Now).
			withMaxEntries(caching.MaxEntries),
		addresses: newSourceCache[FoundAddress](caching.AddressTTL, caching.StaleTTL, time.Now).
			withMaxEntries(caching.MaxEntries),
		now: time.Now,
	}
}

// Search returns the places matching query, those near `near` first, named in language, for the account userID.
func (s *PlaceSearchService) Search(
	ctx context.Context,
	userID uuid.UUID,
	query string,
	near external.Position,
	language string,
) ([]FoundPlace, error) {
	query = strings.Join(strings.Fields(query), " ")
	length := utf8.RuneCountInString(query)
	if length < s.limits.MinQueryLength || length > s.limits.MaxQueryLength ||
		!validPosition(near.Latitude, near.Longitude) || !supportedLanguages[language] {
		return nil, ErrInvalidSearch
	}
	// Whatever the case: "Louvre" and "louvre" are one search for Photon.
	key := strings.Join([]string{language, roundedPosition(near, s.limits.AreaDecimals), strings.ToLower(query)}, "|")
	return callPhoton(ctx, s, s.searches, key, userID, func(ctx context.Context) ([]FoundPlace, error) {
		places, err := s.photon.Search(ctx, query, near, language, s.limits.MaxResults)
		return foundPlaces(places), err
	})
}

// Address returns the approximate address of `at`, in language, for the account userID: empty when nothing is known
// around it (at sea).
func (s *PlaceSearchService) Address(
	ctx context.Context,
	userID uuid.UUID,
	at external.Position,
	language string,
) (FoundAddress, error) {
	if !validPosition(at.Latitude, at.Longitude) || !supportedLanguages[language] {
		return FoundAddress{}, ErrInvalidSearch
	}
	key := language + "|" + roundedPosition(at, s.limits.AddressDecimals)
	return callPhoton(ctx, s, s.addresses, key, userID, func(ctx context.Context) (FoundAddress, error) {
		place, found, err := s.nearestAddress(ctx, at, language)
		if err != nil || !found {
			return FoundAddress{}, err
		}
		return FoundAddress{Label: addressLabel(place), City: townOf(place)}, nil
	})
}

// nearestAddress is the postal address next to `at` (a number in a street), else the nearest place of any kind: a
// monument, a beach, a street. Found is false at sea. Two calls at most, one in a town.
func (s *PlaceSearchService) nearestAddress(ctx context.Context, at external.Position, language string) (
	external.PhotonPlace,
	bool,
	error,
) {
	houses, err := s.photon.Reverse(ctx, at, language, external.ReverseFilter{
		Limit: 1, Layer: photonHouseLayer, RadiusKm: s.limits.HouseRadiusKm,
	})
	if err != nil {
		return external.PhotonPlace{}, false, err
	}
	if len(houses) > 0 {
		return houses[0], true, nil
	}
	places, err := s.photon.Reverse(ctx, at, language, external.ReverseFilter{Limit: 1})
	if err != nil || len(places) == 0 {
		return external.PhotonPlace{}, false, err
	}
	return places[0], true, nil
}

// callPhoton answers key from cache, or by call within the account's daily limit, and counts what it cost. A function,
// not a method: a method cannot take its own type parameter.
func callPhoton[V any](
	ctx context.Context,
	s *PlaceSearchService,
	cache *sourceCache[V],
	key string,
	userID uuid.UUID,
	call func(context.Context) (V, error),
) (V, error) {
	value, hit, err := cache.get(ctx, key, func(ctx context.Context) (V, error) {
		if err := s.checkDailyLimit(ctx, userID); err != nil {
			var zero V
			return zero, err
		}
		// The time counted includes the wait for a free slot (external.Options.MinInterval).
		start := time.Now()
		value, err := call(ctx)
		if errors.Is(err, external.ErrBusy) {
			// Not called at all: nothing to count.
			s.logger.Warn("place search skipped: Photon queue full")
			return value, err
		}
		s.calls.Record(ctx, NewAPICall(APIServicePhoton, &userID, err, time.Since(start)))
		if err != nil {
			s.logger.Error("call Photon", "error", err)
		}
		return value, err
	})
	if hit {
		s.calls.Record(ctx, NewAPICacheHit(APIServicePhoton, &userID))
	}
	switch {
	case err == nil:
		return value, nil
	case errors.Is(err, ErrSearchDailyLimit):
		return value, err
	default:
		return value, fmt.Errorf("%w: %w", ErrSearchUnavailable, err)
	}
}

// checkDailyLimit refuses a call past the account's daily limit. Counted in the database, which keeps every call: the
// rows of the last calls may still be on their way (APICallRecorder), a few calls over at most.
func (s *PlaceSearchService) checkDailyLimit(ctx context.Context, userID uuid.UUID) error {
	count, err := s.counter.CountUserAPICallsSince(ctx, models.CountUserAPICallsSinceParams{
		UserID:  &userID,
		Service: string(APIServicePhoton),
		Since:   s.now().Add(-s.limits.DailyWindow),
	})
	if err != nil {
		return fmt.Errorf("count photon calls: %w", err)
	}
	if count >= int64(s.limits.DailyLimit) {
		return ErrSearchDailyLimit
	}
	return nil
}

// roundedPosition writes position with decimals: near points share a cache key.
func roundedPosition(position external.Position, decimals int) string {
	scale := math.Pow10(decimals)
	round := func(degrees float64) string {
		return strconv.FormatFloat(math.Round(degrees*scale)/scale, 'f', decimals, 64)
	}
	return round(position.Latitude) + "," + round(position.Longitude)
}

// foundPlaces keeps the places that have a name, or at least a street: a town or a region alone is of no use.
func foundPlaces(places []external.PhotonPlace) []FoundPlace {
	found := make([]FoundPlace, 0, len(places))
	for _, place := range places {
		name := place.Name
		if name == "" {
			name = joinNonEmpty(" ", place.HouseNumber, place.Street)
		}
		if name == "" {
			continue
		}
		found = append(found, FoundPlace{
			Name:      name,
			Address:   joinNonEmpty(", ", differentFrom(name, streetOf(place)), postalTown(place, name)),
			Latitude:  place.Position.Latitude,
			Longitude: place.Position.Longitude,
			Country:   strings.ToUpper(place.CountryCode),
			Category:  guessCategory(place.OSMKey, place.OSMValue),
		})
	}
	return found
}

// addressLabel is the address shown under a pin and kept with a place: its street, else the name of what is there,
// then its postcode and town ("Więźniów Oświęcimia 55, 32-600 Oświęcim"), for a taxi or a GPS.
func addressLabel(place external.PhotonPlace) string {
	lead := streetOf(place)
	if lead == "" {
		lead = place.Name
	}
	return joinNonEmpty(", ", lead, postalTown(place, lead))
}

// postalTown is the postcode and town of a place, the town left out when it repeats `lead` (a town itself).
func postalTown(place external.PhotonPlace, lead string) string {
	return joinNonEmpty(" ", place.Postcode, differentFrom(lead, townOf(place)))
}

// streetOf is the number and street of a place, in the order of its country ("12 rue Mercière", "Grand-Place 1"),
// empty when unknown.
func streetOf(place external.PhotonPlace) string {
	if numberFirst(place.CountryCode) {
		return joinNonEmpty(" ", place.HouseNumber, place.Street)
	}
	return joinNonEmpty(" ", place.Street, place.HouseNumber)
}

// numberFirst tells the countries that write the house number before the street, as Google Maps shows their
// addresses; most others write it after.
func numberFirst(countryCode string) bool {
	switch strings.ToUpper(countryCode) {
	case "FR", "MC", "LU", "GB", "IE", "US", "CA", "AU", "NZ":
		return true
	default:
		return false
	}
}

// townOf is the town of a place, else the widest area known: a peak has no town.
func townOf(place external.PhotonPlace) string {
	for _, area := range []string{place.City, place.District, place.County, place.State} {
		if area != "" {
			return area
		}
	}
	return ""
}

func differentFrom(name, part string) string {
	if strings.EqualFold(name, part) {
		return ""
	}
	return part
}

func joinNonEmpty(separator string, parts ...string) string {
	kept := make([]string, 0, len(parts))
	for _, part := range parts {
		if part = strings.TrimSpace(part); part != "" {
			kept = append(kept, part)
		}
	}
	return strings.Join(kept, separator)
}
