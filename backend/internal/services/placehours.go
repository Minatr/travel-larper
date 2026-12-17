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

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// OSMObjectSource reads objects of OpenStreetMap with their tags (external.Overpass).
type OSMObjectSource interface {
	Object(ctx context.Context, objectType string, id int64) ([]external.OSMObject, error)
	NamedAround(ctx context.Context, at external.Position, radiusMeters int) ([]external.OSMObject, error)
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
	// Daily caps the calls to Overpass of one account.
	Daily DailyLimit
	// WebsiteMaxLength bounds a website offered, as a place's own.
	WebsiteMaxLength int
}

// HoursLookup is a place after its hours were looked up, and the website OpenStreetMap knows when the place has none:
// offered to the user, never saved.
type HoursLookup struct {
	Place   Place
	Website string
}

// PlaceHoursService looks the opening hours of a user's places up in OpenStreetMap, by Overpass: the object the place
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
		daily:     newDailyLimiter(counter, APIServiceOverpass, settings.Daily),
		settings:  settings,
		logger:    logger,
		objects: newSourceCache[[]external.OSMObject](settings.CacheTTL, settings.StaleTTL, time.Now).
			withMaxEntries(settings.CacheMaxEntries),
	}
}

// Lookup looks up and saves the hours of the place `id` of userID: found, missing (a house, a forest) or unreadable.
// ErrPlaceNotFound for someone else's place, ErrManualHours for hours set by hand, ErrDailyLimit past the account's
// calls, ErrSearchUnavailable when Overpass does not answer.
func (s *PlaceHoursService) Lookup(ctx context.Context, userID, id uuid.UUID) (HoursLookup, error) {
	place, err := s.ownPlace(ctx, userID, id)
	if err != nil {
		return HoursLookup{}, err
	}
	if place.HoursStatus == hoursStatusManual {
		return HoursLookup{}, ErrManualHours
	}
	objects, err := s.fetch(ctx, userID, place)
	if err != nil {
		return HoursLookup{}, err
	}
	object, ok := s.match(objects, place)
	params, err := s.hoursParams(userID, place, object, ok)
	if err != nil {
		return HoursLookup{}, err
	}
	row, saved, err := s.store.SetOwnPlaceHours(ctx, params)
	if err != nil {
		return HoursLookup{}, fmt.Errorf("save looked up hours: %w", err)
	}
	if !saved {
		// Set by hand while the lookup ran, or deleted.
		if _, err := s.ownPlace(ctx, userID, id); err != nil {
			return HoursLookup{}, err
		}
		return HoursLookup{}, ErrManualHours
	}
	updated, err := newPlace(models.ListPlacesRow(row))
	if err != nil {
		return HoursLookup{}, err
	}
	lookup := HoursLookup{Place: updated}
	if website := osmWebsite(object); ok && updated.Website == "" &&
		validWebLink(website, s.settings.WebsiteMaxLength) {
		lookup.Website = website
	}
	return lookup, nil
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

// fetch asks Overpass for the place's object, or the named objects around it, from the cache when known; every call
// and every answer of the cache is counted for the account.
func (s *PlaceHoursService) fetch(ctx context.Context, userID uuid.UUID, place Place) ([]external.OSMObject, error) {
	objectType, objectID, byReference := splitOSMRef(place.OSMRef)
	at := external.Position{Latitude: place.Latitude, Longitude: place.Longitude}
	key := "ref:" + place.OSMRef
	if !byReference {
		key = "near:" + roundedPosition(at, s.settings.KeyDecimals)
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
			objects, err = s.source.NamedAround(ctx, at, s.settings.MatchRadiusMeters)
		}
		if errors.Is(err, external.ErrBusy) {
			// Not called at all: nothing to count.
			s.logger.Warn("overpass lookup skipped: queue full")
			return nil, err
		}
		s.calls.Record(ctx, NewAPICall(APIServiceOverpass, &userID, err, time.Since(start)))
		if err != nil {
			s.logger.Error("call Overpass", "error", err)
		}
		return objects, err
	})
	if hit {
		s.calls.Record(ctx, NewAPICacheHit(APIServiceOverpass, &userID))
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
	}
	params.HoursStatus = &status
	return params, nil
}

// osmWebsite is an object's website, under either of its usual tags.
func osmWebsite(object external.OSMObject) string {
	if website := object.Tags["website"]; website != "" {
		return website
	}
	return object.Tags["contact:website"]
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
