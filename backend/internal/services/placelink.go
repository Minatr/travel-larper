package services

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
)

// earthRadiusMeters is the mean radius of the Earth, for the distance between a link's place and one found by name.
const earthRadiusMeters = 6371000

// GoogleMapsSource reads where a Google Maps short link leads (external.GoogleMaps).
type GoogleMapsSource interface {
	Resolve(ctx context.Context, shortLink string) (string, error)
}

// PlaceNameSearcher finds places by name near a point, for an account (PlaceSearchService).
type PlaceNameSearcher interface {
	Search(ctx context.Context, userID uuid.UUID, query string, near external.Position, language string) (
		[]FoundPlace,
		error,
	)
}

// LinkedPlace is the place of a Google Maps link, not saved yet. Name, Address, Country and Category are empty when
// unknown: a dropped pin has no name, and only a place found by Photon under the same name gives the rest.
type LinkedPlace struct {
	Name      string
	Address   string
	Latitude  float64
	Longitude float64
	Country   string
	Category  string
}

// PlaceLinkSettings are the bounds of the links read and of their cache (internal/config).
type PlaceLinkSettings struct {
	// MaxLength bounds the pasted text, in characters.
	MaxLength int
	// MatchRadiusMeters is how near a place found by Photon under the same name must be to stand for the link's.
	MatchRadiusMeters float64
	CacheTTL          time.Duration
	CacheMaxEntries   int
	// Daily caps the calls to Google of one account.
	Daily DailyLimit
}

// PlaceLinkService reads the place of a Google Maps link: its name and position from the link itself, after asking
// Google where a short link leads (counted, cached, within the account's daily limit); then its category and address
// from Photon, when it knows a place of that name right there.
type PlaceLinkService struct {
	google   GoogleMapsSource
	places   PlaceNameSearcher
	calls    APICallSink
	daily    dailyLimiter
	settings PlaceLinkSettings
	logger   *slog.Logger
	links    *sourceCache[string]
}

// NewPlaceLinkService creates a PlaceLinkService.
func NewPlaceLinkService(
	google GoogleMapsSource,
	places PlaceNameSearcher,
	calls APICallSink,
	counter APICallCounter,
	settings PlaceLinkSettings,
	logger *slog.Logger,
) *PlaceLinkService {
	return &PlaceLinkService{
		google:   google,
		places:   places,
		calls:    calls,
		daily:    newDailyLimiter(counter, APIServiceGoogleMaps, settings.Daily),
		settings: settings,
		logger:   logger,
		// A shared link always leads to the same place: no staler answer than a fresh one.
		links: newSourceCache[string](settings.CacheTTL, settings.CacheTTL, time.Now).
			withMaxEntries(settings.CacheMaxEntries),
	}
}

// Find returns the place of the Google Maps link in text, for the account userID, named in language when Photon knows
// it. ErrInvalidLink without a Google Maps link, ErrNotAPlace for a link to no precise place, ErrDailyLimit past the
// account's calls to Google, ErrSearchUnavailable when Google does not answer for a short link.
func (s *PlaceLinkService) Find(ctx context.Context, userID uuid.UUID, text, language string) (LinkedPlace, error) {
	if utf8.RuneCountInString(text) > s.settings.MaxLength || !supportedLanguages[language] {
		return LinkedPlace{}, ErrInvalidLink
	}
	link, err := parseMapsLink(text)
	if err != nil {
		return LinkedPlace{}, err
	}
	if link.short {
		target, err := s.resolve(ctx, userID, link.url.String())
		if err != nil {
			return LinkedPlace{}, err
		}
		// Only to Google Maps itself: a short link leading elsewhere is no place of ours.
		if link, err = parseMapsLink(target); err != nil || link.short {
			return LinkedPlace{}, ErrNotAPlace
		}
	}
	point, err := pointOfMapsLink(link.url)
	if err != nil {
		return LinkedPlace{}, err
	}
	place := LinkedPlace{Name: point.name, Latitude: point.position.Latitude, Longitude: point.position.Longitude}
	s.addDetails(ctx, userID, &place, language)
	return place, nil
}

// resolve asks Google where shortLink leads, from the cache when known; every call and every answer of the cache is
// counted for the account.
func (s *PlaceLinkService) resolve(ctx context.Context, userID uuid.UUID, shortLink string) (string, error) {
	target, hit, err := s.links.get(ctx, shortLink, func(ctx context.Context) (string, error) {
		if err := s.daily.check(ctx, userID); err != nil {
			return "", err
		}
		start := time.Now()
		target, err := s.google.Resolve(ctx, shortLink)
		if errors.Is(err, external.ErrBusy) {
			// Not called at all: nothing to count.
			s.logger.Warn("google maps link skipped: queue full")
			return target, err
		}
		s.calls.Record(ctx, NewAPICall(APIServiceGoogleMaps, &userID, err, time.Since(start)))
		if err != nil && !errors.Is(err, external.ErrNotFound) {
			s.logger.Error("call Google Maps", "error", err)
		}
		return target, err
	})
	if hit {
		s.calls.Record(ctx, NewAPICacheHit(APIServiceGoogleMaps, &userID))
	}
	switch {
	case err == nil:
		return target, nil
	case errors.Is(err, external.ErrNotFound):
		return "", ErrNotAPlace
	case errors.Is(err, ErrDailyLimit):
		return "", err
	default:
		return "", fmt.Errorf("%w: %w", ErrSearchUnavailable, err)
	}
}

// addDetails completes place with the category, address and country of a place Photon finds under its name right
// there. Without a name, with Photon failing or the day's searches used up, the place stays as the link has it.
func (s *PlaceLinkService) addDetails(ctx context.Context, userID uuid.UUID, place *LinkedPlace, language string) {
	if place.Name == "" {
		return
	}
	at := external.Position{Latitude: place.Latitude, Longitude: place.Longitude}
	found, err := s.places.Search(ctx, userID, place.Name, at, language)
	if err != nil {
		s.logger.Info("google maps link without details", "error", err)
		return
	}
	for _, candidate := range found {
		near := external.Position{Latitude: candidate.Latitude, Longitude: candidate.Longitude}
		if sameName(candidate.Name, place.Name) && distanceMeters(at, near) <= s.settings.MatchRadiusMeters {
			place.Address, place.Country, place.Category = candidate.Address, candidate.Country, candidate.Category
			return
		}
	}
}

// sameName tells two names of one place, whatever the case, one holding the other: "Louvre" and "Musée du Louvre".
func sameName(a, b string) bool {
	a, b = strings.ToLower(strings.TrimSpace(a)), strings.ToLower(strings.TrimSpace(b))
	return a != "" && b != "" && (strings.Contains(a, b) || strings.Contains(b, a))
}

// distanceMeters is the great-circle distance between two points (haversine formula).
func distanceMeters(from, to external.Position) float64 {
	toRadians := func(degrees float64) float64 { return degrees * math.Pi / 180 }
	latitudeDelta := toRadians(to.Latitude - from.Latitude)
	longitudeDelta := toRadians(to.Longitude - from.Longitude)
	h := math.Sin(latitudeDelta/2)*math.Sin(latitudeDelta/2) +
		math.Cos(toRadians(from.Latitude))*math.Cos(toRadians(to.Latitude))*
			math.Sin(longitudeDelta/2)*math.Sin(longitudeDelta/2)
	return 2 * earthRadiusMeters * math.Asin(math.Sqrt(h))
}
