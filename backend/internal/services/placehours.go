package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// OSMObjectSource reads objects of OpenStreetMap with their tags (external.Nominatim).
type OSMObjectSource interface {
	Object(ctx context.Context, objectType string, id int64) ([]external.OSMObject, error)
	Named(ctx context.Context, name string, at external.Position, radiusMeters int) ([]external.OSMObject, error)
}

// PlaceHoursStore reads a user's place and saves its hours (models.Queries).
type PlaceHoursStore interface {
	GetOwnPlace(ctx context.Context, arg models.GetPlaceParams) (models.GetPlaceRow, bool, error)
	SetOwnPlaceHours(ctx context.Context, arg models.SetPlaceHoursParams) (models.SetPlaceHoursRow, bool, error)
}

// PlaceHoursSettings are the bounds of the lookups and of their cache (internal/config).
type PlaceHoursSettings struct {
	// MatchRadiusMeters is how near an object of the same name must be to stand for a place without a reference.
	MatchRadiusMeters int
	// KeyDecimals rounds a place's position in the cache key.
	KeyDecimals     int
	CacheTTL        time.Duration
	StaleTTL        time.Duration
	CacheMaxEntries int
	// Daily caps the calls to Nominatim of one account.
	Daily DailyLimit
	// WebsiteMaxLength bounds a website offered, as a place's own.
	WebsiteMaxLength int
	// NameMaxLength bounds the name of a place about to be added, as a place's own.
	NameMaxLength int
	// PhoneMaxLength bounds a phone number offered, as a place's own.
	PhoneMaxLength int
}

// PlaceHoursService looks the opening hours of a user's places up in OpenStreetMap, by Nominatim: the object the place
// was found as, or else one of the same name right there. Every call is counted, cached, and within the account's
// daily limit. It never replaces hours set by hand.
type PlaceHoursService struct {
	source    OSMObjectSource
	store     PlaceHoursStore
	timeZones TimeZoneFinder
	calls     APICallSink
	daily     dailyLimiter
	settings  PlaceHoursSettings
	logger    *slog.Logger
	objects   *sourceCache[[]external.OSMObject]
}

// NewPlaceHoursService creates a PlaceHoursService.
func NewPlaceHoursService(
	source OSMObjectSource,
	store PlaceHoursStore,
	timeZones TimeZoneFinder,
	calls APICallSink,
	counter APICallCounter,
	settings PlaceHoursSettings,
	logger *slog.Logger,
) *PlaceHoursService {
	return &PlaceHoursService{
		source:    source,
		store:     store,
		timeZones: timeZones,
		calls:     calls,
		daily:     newDailyLimiter(counter, APIServiceNominatim, settings.Daily),
		settings:  settings,
		logger:    logger,
		objects: newSourceCache[[]external.OSMObject](settings.CacheTTL, settings.StaleTTL, time.Now).
			withMaxEntries(settings.CacheMaxEntries),
	}
}

// Lookup looks up and saves the hours of the place `id` of userID: found, missing (a house, a forest) or unreadable.
// ErrPlaceNotFound for someone else's place, ErrManualHours for hours set by hand, ErrDailyLimit past the account's
// calls, ErrSearchUnavailable when Nominatim does not answer.
func (s *PlaceHoursService) Lookup(ctx context.Context, userID, id uuid.UUID) (Place, error) {
	place, err := s.ownPlace(ctx, userID, id)
	if err != nil {
		return Place{}, err
	}
	if place.HoursStatus == hoursStatusManual {
		return Place{}, ErrManualHours
	}
	objects, err := s.fetch(ctx, userID, place)
	if err != nil {
		return Place{}, err
	}
	object, ok := s.match(objects, place)
	params, err := s.hoursParams(userID, place, object, ok)
	if err != nil {
		return Place{}, err
	}
	row, saved, err := s.store.SetOwnPlaceHours(ctx, params)
	if err != nil {
		return Place{}, fmt.Errorf("save looked up hours: %w", err)
	}
	if !saved {
		// Set by hand while the lookup ran, or deleted.
		if _, err := s.ownPlace(ctx, userID, id); err != nil {
			return Place{}, err
		}
		return Place{}, ErrManualHours
	}
	return newPlace(models.ListPlacesRow(row))
}

// OSMTarget is a place about to be added, for what OpenStreetMap tells of it: the object it was found as, or else its
// name and position, matched like a saved place's.
type OSMTarget struct {
	OSMRef    string
	Latitude  float64
	Longitude float64
	Name      string
}

// Info returns what OpenStreetMap tells of a place about to be added (website, phone, free, means of payment), all
// empty when nothing matches: offered in its form, never saved. The answer is cached like a lookup of hours, which
// the place's own then reads once added. ErrInvalidPlace for a malformed reference, or else a position out of range
// or a blank or too long name; ErrDailyLimit and ErrSearchUnavailable as Lookup.
func (s *PlaceHoursService) Info(ctx context.Context, userID uuid.UUID, target OSMTarget) (OSMInfo, error) {
	place := Place{OSMRef: target.OSMRef, Latitude: target.Latitude, Longitude: target.Longitude}
	if target.OSMRef != "" {
		if _, _, ok := splitOSMRef(target.OSMRef); !ok {
			return OSMInfo{}, ErrInvalidPlace
		}
	} else {
		name := strings.TrimSpace(target.Name)
		if !validPosition(target.Latitude, target.Longitude) || name == "" ||
			utf8.RuneCountInString(name) > s.settings.NameMaxLength {
			return OSMInfo{}, ErrInvalidPlace
		}
		place.Name = name
	}
	objects, err := s.fetch(ctx, userID, place)
	if err != nil {
		return OSMInfo{}, err
	}
	object, found := s.match(objects, place)
	if !found {
		return OSMInfo{PaymentMethods: []string{}}, nil
	}
	return readOSMInfo(object, s.settings.WebsiteMaxLength, s.settings.PhoneMaxLength), nil
}

func (s *PlaceHoursService) ownPlace(ctx context.Context, userID, id uuid.UUID) (Place, error) {
	row, found, err := s.store.GetOwnPlace(ctx, models.GetPlaceParams{ID: id, UserID: userID})
	if err != nil {
		return Place{}, fmt.Errorf("get place: %w", err)
	}
	if !found {
		return Place{}, ErrPlaceNotFound
	}
	return newPlace(models.ListPlacesRow(row))
}

// fetch asks Nominatim for the place's object, or the objects of its name around it, from the cache when known; every
// call and every answer of the cache is counted for the account.
func (s *PlaceHoursService) fetch(ctx context.Context, userID uuid.UUID, place Place) ([]external.OSMObject, error) {
	objectType, objectID, byReference := splitOSMRef(place.OSMRef)
	at := external.Position{Latitude: place.Latitude, Longitude: place.Longitude}
	key := "ref:" + place.OSMRef
	if !byReference {
		key = "near:" + roundedPosition(at, s.settings.KeyDecimals) + ":" + strings.ToLower(place.Name)
	}
	objects, hit, err := s.objects.get(ctx, key, func(ctx context.Context) ([]external.OSMObject, error) {
		if err := s.daily.check(ctx, userID); err != nil {
			return nil, err
		}
		start := time.Now()
		var objects []external.OSMObject
		var err error
		if byReference {
			objects, err = s.source.Object(ctx, objectType, objectID)
		} else {
			objects, err = s.source.Named(ctx, place.Name, at, s.settings.MatchRadiusMeters)
		}
		if errors.Is(err, external.ErrBusy) {
			// Not called at all: nothing to count.
			s.logger.Warn("nominatim lookup skipped: queue full")
			return nil, err
		}
		s.calls.Record(ctx, NewAPICall(APIServiceNominatim, &userID, err, time.Since(start)))
		if err != nil {
			s.logger.Error("call Nominatim", "error", err)
		}
		return objects, err
	})
	if hit {
		s.calls.Record(ctx, NewAPICacheHit(APIServiceNominatim, &userID))
	}
	switch {
	case err == nil:
		return objects, nil
	case errors.Is(err, ErrDailyLimit):
		return nil, err
	default:
		return nil, fmt.Errorf("%w: %w", ErrSearchUnavailable, err)
	}
}

// match picks the place's object: the one read by reference, or else the first of the same name within the radius,
// one with opening hours first.
func (s *PlaceHoursService) match(objects []external.OSMObject, place Place) (external.OSMObject, bool) {
	if place.OSMRef != "" {
		if len(objects) == 0 {
			return external.OSMObject{}, false
		}
		return objects[0], true
	}
	var named []external.OSMObject
	for _, object := range objects {
		if namedLike(object, place.Name) {
			named = append(named, object)
		}
	}
	for _, object := range named {
		if object.Tags["opening_hours"] != "" {
			return object, true
		}
	}
	if len(named) > 0 {
		return named[0], true
	}
	return external.OSMObject{}, false
}

// namedLike tells an object named like the place in any of its names: "Louvre" matches name:fr "Musée du Louvre".
func namedLike(object external.OSMObject, name string) bool {
	for key, value := range object.Tags {
		isName := key == "name" || strings.HasPrefix(key, "name:") || key == "alt_name" || key == "official_name"
		if isName && sameName(value, name) {
			return true
		}
	}
	return false
}

// hoursParams turns what was found into the saved hours: none found or no opening_hours tag is missing; hours the
// decoder cannot read are unreadable. Found hours come with the place's time zone, worked out if it has none yet.
func (s *PlaceHoursService) hoursParams(
	userID uuid.UUID,
	place Place,
	object external.OSMObject,
	found bool,
) (models.SetPlaceHoursParams, error) {
	params := models.SetPlaceHoursParams{ID: place.ID, UserID: userID, KeepManual: true}
	text := object.Tags["opening_hours"]
	status := hoursStatusMissing
	if found && text != "" {
		status = hoursStatusUnreadable
		if hours, ok := ParseOSMHours(text); ok {
			encoded, err := json.Marshal(hours)
			if err != nil {
				return models.SetPlaceHoursParams{}, fmt.Errorf("encode hours: %w", err)
			}
			timeZone := place.TimeZone
			if timeZone == "" {
				if timeZone, err = s.timeZones.TimeZoneAt(place.Latitude, place.Longitude); err != nil {
					return models.SetPlaceHoursParams{}, err
				}
			}
			status, params.Hours, params.TimeZone = hoursStatusFound, encoded, nonEmpty(timeZone)
		}
		params.HoursCheckedOn = osmCheckedOn(object)
	}
	params.HoursStatus = &status
	return params, nil
}

// splitOSMRef reads "way/123"; false when empty or malformed.
func splitOSMRef(ref string) (objectType string, id int64, ok bool) {
	objectType, number, found := strings.Cut(ref, "/")
	if !found || !osmRefPattern.MatchString(ref) {
		return "", 0, false
	}
	id, err := strconv.ParseInt(number, 10, 64)
	return objectType, id, err == nil
}
