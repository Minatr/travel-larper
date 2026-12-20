package services

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// fakePhoton answers places, or err, and keeps what it was asked. A reverse search for houses answers houses.
type fakePhoton struct {
	mu       sync.Mutex
	places   []external.PhotonPlace
	houses   []external.PhotonPlace
	err      error
	searches []string
	reverses []external.ReverseFilter
}

func (f *fakePhoton) Search(
	_ context.Context, query string, _ external.Position, _ string, _ int,
) ([]external.PhotonPlace, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.searches = append(f.searches, query)
	return f.places, f.err
}

func (f *fakePhoton) Reverse(
	_ context.Context, _ external.Position, _ string, filter external.ReverseFilter,
) ([]external.PhotonPlace, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.reverses = append(f.reverses, filter)
	if filter.Layer == "house" {
		return f.houses, f.err
	}
	return f.places, f.err
}

func (f *fakePhoton) callCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.searches) + len(f.reverses)
}

// fakeCallCounter answers count, or err, and keeps what it was asked.
type fakeCallCounter struct {
	count int64
	err   error
	got   models.CountUserAPICallsSinceParams
}

func (f *fakeCallCounter) CountUserAPICallsSince(
	_ context.Context, arg models.CountUserAPICallsSinceParams,
) (int64, error) {
	f.got = arg
	return f.count, f.err
}

var (
	testSearcher = uuid.New()
	paris        = external.Position{Latitude: 48.8566, Longitude: 2.3522}
	louvre       = external.PhotonPlace{
		Position:    external.Position{Latitude: 48.8606, Longitude: 2.3376},
		Name:        "Musée du Louvre",
		Street:      "Rue de Rivoli",
		City:        "Paris",
		CountryCode: "fr",
		OSMKey:      "tourism",
		OSMValue:    "museum",
		OSMType:     "W",
		OSMID:       24237451,
	}
)

const testDailyLimit = 500

func newTestPlaceSearch(photon *fakePhoton, counter *fakeCallCounter, calls *fakeAPICalls) *PlaceSearchService {
	return NewPlaceSearchService(
		photon,
		calls,
		counter,
		PlaceSearchLimits{
			MinQueryLength:  3,
			MaxQueryLength:  100,
			MaxResults:      10,
			Daily:           DailyLimit{Calls: testDailyLimit, Window: 24 * time.Hour},
			AreaDecimals:    1,
			AddressDecimals: 4,
			HouseRadiusKm:   0.1,
		},
		PlaceSearchCaching{SearchTTL: time.Hour, AddressTTL: time.Hour, StaleTTL: time.Hour, MaxEntries: 100},
		slog.New(slog.NewTextHandler(io.Discard, nil)),
	)
}

func TestPlaceSearch(t *testing.T) {
	photon := &fakePhoton{places: []external.PhotonPlace{
		louvre,
		// An address alone: named after its street.
		{HouseNumber: "12", Street: "Rue Mercière", City: "Lyon", CountryCode: "fr"},
		// A street: an address too, though named.
		{Name: "Rue Dorée", City: "Châteauroux", CountryCode: "fr", OSMKey: "highway", OSMValue: "residential"},
		// A region alone: of no use.
		{State: "Bretagne", CountryCode: "fr"},
	}}
	calls := &fakeAPICalls{}
	service := newTestPlaceSearch(photon, &fakeCallCounter{}, calls)

	places, err := service.Search(context.Background(), testSearcher, "  louvre  ", paris, "fr")
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	want := []FoundPlace{
		{
			Name:      "Musée du Louvre",
			Address:   "Rue de Rivoli, Paris",
			Latitude:  48.8606,
			Longitude: 2.3376,
			Country:   "FR",
			Category:  "visit",
			OSMRef:    "way/24237451",
		},
		// No OpenStreetMap object given: no reference.
		{Name: "12 Rue Mercière", Address: "Lyon", Country: "FR", IsAddress: true},
		{Name: "Rue Dorée", Address: "Châteauroux", Country: "FR", IsAddress: true},
	}
	if !reflect.DeepEqual(places, want) {
		t.Fatalf("Search() = %+v, want %+v", places, want)
	}
	if !slices.Equal(photon.searches, []string{"louvre"}) {
		t.Fatalf("Photon searched %q, want the query trimmed", photon.searches)
	}

	// The same search, whatever its case, near the same point: answered by the cache.
	if _, err := service.Search(context.Background(), testSearcher, "Louvre", paris, "fr"); err != nil {
		t.Fatalf("second Search() error = %v", err)
	}
	if photon.callCount() != 1 {
		t.Fatalf("Photon called %d times, want 1: the second search is cached", photon.callCount())
	}
	if got := calls.outcomes(); !slices.Equal(got, []APICallOutcome{APICallOK, APICallCacheHit}) {
		t.Fatalf("calls counted = %v, want one call then one answer of the cache", got)
	}
}

func TestPlaceSearchRefusesInvalidSearches(t *testing.T) {
	tests := []struct {
		name     string
		query    string
		near     external.Position
		language string
	}{
		{name: "too short", query: " lo ", near: paris, language: "fr"},
		{name: "too long", query: strings.Repeat("a", 101), near: paris, language: "fr"},
		{name: "position out of range", query: "louvre", near: external.Position{Latitude: 91}, language: "fr"},
		{name: "unknown language", query: "louvre", near: paris, language: "de"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			photon := &fakePhoton{}
			service := newTestPlaceSearch(photon, &fakeCallCounter{}, &fakeAPICalls{})

			_, err := service.Search(context.Background(), testSearcher, tt.query, tt.near, tt.language)

			if !errors.Is(err, ErrInvalidSearch) || photon.callCount() != 0 {
				t.Fatalf("Search() error = %v after %d calls, want ErrInvalidSearch without a call", err,
					photon.callCount())
			}
		})
	}
}

func TestPlaceSearchDailyLimit(t *testing.T) {
	photon := &fakePhoton{places: []external.PhotonPlace{louvre}}
	counter := &fakeCallCounter{count: testDailyLimit}
	service := newTestPlaceSearch(photon, counter, &fakeAPICalls{})
	before := time.Now()

	_, err := service.Search(context.Background(), testSearcher, "louvre", paris, "fr")

	if !errors.Is(err, ErrDailyLimit) || photon.callCount() != 0 {
		t.Fatalf("Search() error = %v after %d calls, want ErrDailyLimit without a call", err,
			photon.callCount())
	}
	since := before.Add(-24 * time.Hour)
	if counter.got.UserID == nil || *counter.got.UserID != testSearcher || counter.got.Service != "photon" ||
		counter.got.Since.Before(since.Add(-time.Minute)) || counter.got.Since.After(since.Add(time.Minute)) {
		t.Fatalf("counted %+v, want the account's Photon calls over the last 24 hours", counter.got)
	}

	// One call under the limit: Photon answers.
	counter.count = testDailyLimit - 1
	if _, err := service.Search(context.Background(), testSearcher, "louvre", paris, "fr"); err != nil {
		t.Fatalf("Search() under the limit: error = %v", err)
	}
}

func TestPlaceSearchUnavailable(t *testing.T) {
	tests := []struct {
		name      string
		photonErr error
		counter   *fakeCallCounter
	}{
		{name: "Photon down", photonErr: errors.New("connection refused"), counter: &fakeCallCounter{}},
		{name: "Photon busy", photonErr: external.ErrBusy, counter: &fakeCallCounter{}},
		{name: "count failing", counter: &fakeCallCounter{err: errors.New("database down")}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			service := newTestPlaceSearch(&fakePhoton{err: tt.photonErr}, tt.counter, &fakeAPICalls{})

			_, err := service.Search(context.Background(), testSearcher, "louvre", paris, "fr")

			if !errors.Is(err, ErrSearchUnavailable) {
				t.Fatalf("Search() error = %v, want ErrSearchUnavailable", err)
			}
		})
	}
}

func TestPlaceAddress(t *testing.T) {
	auschwitz := external.PhotonPlace{Name: "Obóz", City: "Oświęcim", OSMKey: "historic", OSMValue: "memorial"}
	tests := []struct {
		name      string
		houses    []external.PhotonPlace
		places    []external.PhotonPlace
		want      FoundAddress
		wantCalls int
	}{
		{
			name: "a postal address nearby",
			houses: []external.PhotonPlace{
				{
					HouseNumber: "55", Street: "Więźniów Oświęcimia", Postcode: "32-600", City: "Oświęcim",
					CountryCode: "pl",
				},
			},
			places:    []external.PhotonPlace{auschwitz},
			want:      FoundAddress{Label: "Więźniów Oświęcimia 55, 32-600 Oświęcim", City: "Oświęcim"},
			wantCalls: 1,
		},
		{
			name:      "none nearby: the nearest place",
			places:    []external.PhotonPlace{auschwitz},
			want:      FoundAddress{Label: "Obóz, Oświęcim", City: "Oświęcim"},
			wantCalls: 2,
		},
		{
			name:      "a place without a town",
			places:    []external.PhotonPlace{{Name: "Pic du Midi", County: "Hautes-Pyrénées"}},
			want:      FoundAddress{Label: "Pic du Midi, Hautes-Pyrénées", City: "Hautes-Pyrénées"},
			wantCalls: 2,
		},
		{name: "at sea", want: FoundAddress{}, wantCalls: 2},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			photon := &fakePhoton{houses: tt.houses, places: tt.places}
			service := newTestPlaceSearch(photon, &fakeCallCounter{}, &fakeAPICalls{})

			address, err := service.Address(context.Background(), testSearcher, paris, "fr")

			if err != nil || address != tt.want {
				t.Fatalf("Address() = %+v, %v; want %+v", address, err, tt.want)
			}
			if len(photon.reverses) != tt.wantCalls || photon.reverses[0].Layer != "house" ||
				photon.reverses[0].RadiusKm != 0.1 {
				t.Fatalf("Photon asked %+v, want the postal addresses within 100 m first, %d calls", photon.reverses,
					tt.wantCalls)
			}
		})
	}
}

// Two points 10 m apart share their address: dragging a pin by a hair costs no call.
func TestPlaceAddressCachedNearby(t *testing.T) {
	photon := &fakePhoton{houses: []external.PhotonPlace{{Street: "Rue Mercière", City: "Lyon"}}}
	service := newTestPlaceSearch(photon, &fakeCallCounter{}, &fakeAPICalls{})

	points := []external.Position{{Latitude: 45.76401, Longitude: 4.83202}, {Latitude: 45.76398, Longitude: 4.832}}
	for _, at := range points {
		if _, err := service.Address(context.Background(), testSearcher, at, "fr"); err != nil {
			t.Fatalf("Address(%v) error = %v", at, err)
		}
	}
	if photon.callCount() != 1 {
		t.Fatalf("Photon called %d times, want 1", photon.callCount())
	}
}

func TestGuessCategory(t *testing.T) {
	tests := []struct{ key, value, want string }{
		{"amenity", "restaurant", "food"},
		{"amenity", "nightclub", "nightlife"},
		{"tourism", "museum", "visit"},
		{"tourism", "hotel", "lodging"},
		{"leisure", "park", "nature"},
		{"shop", "bakery", "shopping"},
		{"historic", "castle", "visit"},
		{"natural", "peak", "nature"},
		{"highway", "residential", ""},
		{"amenity", "parking", ""},
	}
	for _, tt := range tests {
		if got := guessCategory(tt.key, tt.value); got != tt.want {
			t.Errorf("guessCategory(%s=%s) = %q, want %q", tt.key, tt.value, got, tt.want)
		}
	}
}

// Past maxEntries, the oldest answer goes: keys typed by the users cannot grow the cache forever.
func TestSourceCacheMaxEntries(t *testing.T) {
	now := testStart
	cache := newSourceCache[string](time.Hour, time.Hour, func() time.Time { return now }).withMaxEntries(2)
	fetches := 0
	fetch := func(context.Context) (string, error) {
		fetches++
		return "answer", nil
	}

	for _, key := range []string{"a", "b", "c"} {
		now = now.Add(time.Minute)
		if _, _, err := cache.get(context.Background(), key, fetch); err != nil {
			t.Fatalf("get(%q) error = %v", key, err)
		}
	}
	if _, _, err := cache.get(context.Background(), "a", fetch); err != nil {
		t.Fatalf("get(a) again: error = %v", err)
	}

	if fetches != 4 {
		t.Fatalf("fetched %d times, want 4: the oldest key (a) was dropped for c", fetches)
	}
}
