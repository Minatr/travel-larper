package services

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

const (
	testHoursDailyLimit    = 200
	testHoursNameMaxLength = 20
)

// fakeOSMSource answers objects, or err, and records what it is asked.
type fakeOSMSource struct {
	objects   []external.OSMObject
	err       error
	calls     int
	gotType   string
	gotID     int64
	gotName   string
	gotAt     external.Position
	gotRadius int
}

func (f *fakeOSMSource) Object(_ context.Context, objectType string, id int64) ([]external.OSMObject, error) {
	f.calls++
	f.gotType, f.gotID = objectType, id
	return f.objects, f.err
}

func (f *fakeOSMSource) Named(
	_ context.Context,
	name string,
	at external.Position,
	radiusMeters int,
) ([]external.OSMObject, error) {
	f.calls++
	f.gotName, f.gotAt, f.gotRadius = name, at, radiusMeters
	return f.objects, f.err
}

// fakeHoursStore answers row for the place, saves what it is given unless saved is false, and records it.
type fakeHoursStore struct {
	row     models.ListPlacesRow
	missing bool
	refuse  bool
	gets    int
	got     *models.SetPlaceHoursParams
}

func (f *fakeHoursStore) GetOwnPlace(_ context.Context, _ models.GetPlaceParams) (models.GetPlaceRow, bool, error) {
	f.gets++
	return models.GetPlaceRow(f.row), !f.missing, nil
}

func (f *fakeHoursStore) SetOwnPlaceHours(
	_ context.Context,
	arg models.SetPlaceHoursParams,
) (models.SetPlaceHoursRow, bool, error) {
	f.got = &arg
	row := f.row
	row.Hours, row.HoursStatus, row.HoursCheckedOn = arg.Hours, arg.HoursStatus, arg.HoursCheckedOn
	if arg.TimeZone != nil {
		row.TimeZone = arg.TimeZone
	}
	return models.SetPlaceHoursRow(row), !f.refuse, nil
}

// louvreRow is a place found as the Louvre's OpenStreetMap object, never looked up.
func louvreRow() models.ListPlacesRow {
	row := placeRow
	row.Name, row.Latitude, row.Longitude, row.OsmRef = "Louvre", 48.8606, 2.3376, ptr("way/24237451")
	return row
}

func newTestPlaceHours(
	source *fakeOSMSource,
	store *fakeHoursStore,
	counter *fakeCallCounter,
	calls *fakeAPICalls,
) *PlaceHoursService {
	return NewPlaceHoursService(source, store, &fakeTimeZones{zone: "Europe/Paris"}, calls, counter, PlaceHoursSettings{
		MatchRadiusMeters: 50,
		KeyDecimals:       4,
		CacheTTL:          time.Hour,
		StaleTTL:          time.Hour,
		CacheMaxEntries:   10,
		Daily:             DailyLimit{Calls: testHoursDailyLimit, Window: 24 * time.Hour},
		WebsiteMaxLength:  100,
		NameMaxLength:     testHoursNameMaxLength,
		PhoneMaxLength:    30,
	}, slog.New(slog.NewTextHandler(io.Discard, nil)))
}

func louvreObject(tags map[string]string) external.OSMObject {
	return external.OSMObject{Type: "way", ID: 24237451, Tags: tags}
}

func TestPlaceHoursLookupByReference(t *testing.T) {
	source := &fakeOSMSource{objects: []external.OSMObject{louvreObject(map[string]string{
		"name": "Musée du Louvre", "opening_hours": "Mo,Th,Sa,Su 09:00-18:00; We,Fr 09:00-21:00",
		"website": "https://www.louvre.fr", "check_date:opening_hours": "2026-10-02", "check_date": "2025-01-01",
	})}}
	store := &fakeHoursStore{row: louvreRow()}
	calls := &fakeAPICalls{}

	place, err := newTestPlaceHours(source, store, &fakeCallCounter{}, calls).Lookup(
		context.Background(), placeOwner, placeID,
	)

	if err != nil {
		t.Fatalf("Lookup() error = %v", err)
	}
	if source.gotType != "way" || source.gotID != 24237451 {
		t.Fatalf("asked Nominatim for %s/%d, want way/24237451", source.gotType, source.gotID)
	}
	got := store.got
	if got == nil || got.ID != placeID || got.UserID != placeOwner || !got.KeepManual ||
		!samePointee(got.HoursStatus, ptr("found")) || !samePointee(got.TimeZone, ptr("Europe/Paris")) {
		t.Fatalf("saved %+v, want found hours of the owner's place, with its zone, never over manual ones", got)
	}
	if got.HoursCheckedOn == nil || !got.HoursCheckedOn.Equal(time.Date(2026, 10, 2, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("saved checked on %v, want the day the hours were checked", got.HoursCheckedOn)
	}
	if place.HoursStatus != "found" || place.Hours == nil || len(place.Hours.Days[1]) != 0 ||
		place.Hours.Days[2][0] != (TimeRange{Opens: "09:00", Closes: "21:00"}) {
		t.Fatalf("place = %+v, want the hours read, closed on Tuesday", place)
	}
	if outcomes := calls.outcomes(); !slices.Equal(outcomes, []APICallOutcome{APICallOK}) {
		t.Fatalf("calls recorded = %v, want one ok", outcomes)
	}
}

// Without a reference (a pin, a Google Maps link): the objects of the same name right there, one with hours first.
func TestPlaceHoursLookupByName(t *testing.T) {
	source := &fakeOSMSource{objects: []external.OSMObject{
		{Type: "node", ID: 1, Tags: map[string]string{"name": "Café Marly", "opening_hours": "08:00-02:00"}},
		{Type: "node", ID: 2, Tags: map[string]string{"name": "Boutique du Louvre", "website": "https://boutique.fr"}},
		{Type: "way", ID: 3, Tags: map[string]string{"name": "Louvre Museum", "name:fr": "Musée du Louvre",
			"opening_hours": "09:00-18:00; Tu off"}},
	}}
	row := louvreRow()
	row.OsmRef = nil
	store := &fakeHoursStore{row: row}

	lookup, err := newTestPlaceHours(source, store, &fakeCallCounter{}, &fakeAPICalls{}).Lookup(
		context.Background(), placeOwner, placeID,
	)

	place := external.Position{Latitude: 48.8606, Longitude: 2.3376}
	if err != nil || source.gotName != "Louvre" || source.gotRadius != 50 || source.gotAt != place {
		t.Fatalf("Lookup() = %v, asked %q around %+v within %d m; want its name at its position within 50 m", err,
			source.gotName, source.gotAt, source.gotRadius)
	}
	if lookup.HoursStatus != "found" || len(lookup.Hours.Days[1]) != 0 {
		t.Fatalf("lookup = %+v, want the museum's hours (closed on Tuesday), not the café's", lookup)
	}
}

func TestPlaceHoursLookupStatuses(t *testing.T) {
	tests := []struct {
		name    string
		objects []external.OSMObject
		want    string
	}{
		{name: "nothing there (a forest)", want: "missing"},
		{
			name:    "no hours",
			objects: []external.OSMObject{louvreObject(map[string]string{"name": "Louvre"})},
			want:    "missing",
		},
		{
			name:    "hours too complex",
			objects: []external.OSMObject{louvreObject(map[string]string{"opening_hours": "Mo-Fr sunrise-sunset"})},
			want:    "unreadable",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakeHoursStore{row: louvreRow()}
			source := &fakeOSMSource{objects: tt.objects}
			service := newTestPlaceHours(source, store, &fakeCallCounter{}, &fakeAPICalls{})

			lookup, err := service.Lookup(context.Background(), placeOwner, placeID)

			if err != nil || !samePointee(store.got.HoursStatus, &tt.want) || store.got.Hours != nil ||
				store.got.TimeZone != nil || lookup.Hours != nil {
				t.Fatalf("Lookup() = %+v, %v, saved %+v; want %s without hours", lookup, err, store.got, tt.want)
			}
		})
	}
}

func TestPlaceHoursInfo(t *testing.T) {
	byReference := OSMTarget{OSMRef: "way/24237451"}
	tests := []struct {
		name   string
		target OSMTarget
		tags   map[string]string
		want   OSMInfo
	}{
		{
			name:   "by reference",
			target: byReference,
			tags: map[string]string{
				"website": "https://www.louvre.fr", "phone": "+33 1 40 20 53 17", "fee": "yes",
				"payment:visa": "yes", "payment:cash": "yes",
			},
			want: OSMInfo{
				Website:        "https://www.louvre.fr",
				Phone:          "+33 1 40 20 53 17",
				PaymentMethods: []string{"card", "cash"},
			},
		},
		{
			name:   "under contact:, the first of several numbers, free",
			target: byReference,
			tags: map[string]string{
				"contact:website": "https://c.fr", "contact:phone": "01 23 45 67 89;06 11", "fee": "no",
			},
			want: OSMInfo{Website: "https://c.fr", Phone: "01 23 45 67 89", Free: true, PaymentMethods: []string{}},
		},
		{
			name:   "a script, a phone with letters, cards refused",
			target: byReference,
			tags:   map[string]string{"website": "javascript:alert(1)", "phone": "call us", "payment:cards": "no"},
			want:   OSMInfo{PaymentMethods: []string{}},
		},
		{
			name:   "by name, right there",
			target: OSMTarget{Latitude: 48.8606, Longitude: 2.3376, Name: " Musée du Louvre "},
			tags:   map[string]string{"name": "Musée du Louvre", "website": "https://www.louvre.fr"},
			want:   OSMInfo{Website: "https://www.louvre.fr", PaymentMethods: []string{}},
		},
		{
			name:   "another name right there",
			target: OSMTarget{Latitude: 48.8606, Longitude: 2.3376, Name: "Café Marly"},
			tags:   map[string]string{"name": "Musée du Louvre", "website": "https://www.louvre.fr"},
			want:   OSMInfo{PaymentMethods: []string{}},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			source := &fakeOSMSource{objects: []external.OSMObject{louvreObject(tt.tags)}}
			service := newTestPlaceHours(source, &fakeHoursStore{}, &fakeCallCounter{}, &fakeAPICalls{})

			got, err := service.Info(context.Background(), placeOwner, tt.target)

			if err != nil || !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("Info() = %+v, %v; want %+v", got, err, tt.want)
			}
		})
	}
}

func TestPlaceHoursInfoRefusesMalformedTargets(t *testing.T) {
	for _, target := range []OSMTarget{
		{OSMRef: "area/1"},
		{Latitude: 48.86, Longitude: 2.34},
		{Latitude: 48.86, Longitude: 2.34, Name: "   "},
		{Latitude: 91, Longitude: 2.34, Name: "Louvre"},
		{Latitude: 48.86, Longitude: 2.34, Name: strings.Repeat("é", testHoursNameMaxLength+1)},
	} {
		source := &fakeOSMSource{}
		service := newTestPlaceHours(source, &fakeHoursStore{}, &fakeCallCounter{}, &fakeAPICalls{})

		if _, err := service.Info(context.Background(), placeOwner, target); !errors.Is(err, ErrInvalidPlace) {
			t.Fatalf("Info(%+v) error = %v, want ErrInvalidPlace", target, err)
		}
		if source.calls != 0 {
			t.Fatalf("Info(%+v) called Nominatim, want no call", target)
		}
	}
}

// The details read in the form, the place's hours once added come from the cache: one call to Nominatim.
func TestPlaceHoursInfoThenLookupCallOnce(t *testing.T) {
	source := &fakeOSMSource{objects: []external.OSMObject{louvreObject(map[string]string{"opening_hours": "24/7"})}}
	service := newTestPlaceHours(source, &fakeHoursStore{row: louvreRow()}, &fakeCallCounter{}, &fakeAPICalls{})

	if _, err := service.Info(context.Background(), placeOwner, OSMTarget{OSMRef: "way/24237451"}); err != nil {
		t.Fatalf("Info() error = %v", err)
	}
	if _, err := service.Lookup(context.Background(), placeOwner, placeID); err != nil {
		t.Fatalf("Lookup() error = %v", err)
	}
	if source.calls != 1 {
		t.Fatalf("Nominatim called %d times, want once", source.calls)
	}
}

func TestPlaceHoursLookupRefusals(t *testing.T) {
	manual := louvreRow()
	manual.HoursStatus = ptr("manual")
	tests := []struct {
		name    string
		store   *fakeHoursStore
		counter *fakeCallCounter
		source  *fakeOSMSource
		wantErr error
		called  bool
	}{
		{name: "place of another user", store: &fakeHoursStore{missing: true}, wantErr: ErrPlaceNotFound},
		{name: "hours set by hand", store: &fakeHoursStore{row: manual}, wantErr: ErrManualHours},
		{
			name:    "day's lookups used up",
			counter: &fakeCallCounter{count: testHoursDailyLimit},
			wantErr: ErrDailyLimit,
		},
		{
			name:    "Nominatim failing",
			source:  &fakeOSMSource{err: errors.New("connection reset")},
			wantErr: ErrSearchUnavailable,
			called:  true,
		},
		{
			// Set by hand while the lookup ran: the query left them alone.
			name:    "hours set by hand meanwhile",
			store:   &fakeHoursStore{row: louvreRow(), refuse: true},
			wantErr: ErrManualHours,
			called:  true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store, counter, source := tt.store, tt.counter, tt.source
			if store == nil {
				store = &fakeHoursStore{row: louvreRow()}
			}
			if counter == nil {
				counter = &fakeCallCounter{}
			}
			if source == nil {
				source = &fakeOSMSource{}
			}

			_, err := newTestPlaceHours(source, store, counter, &fakeAPICalls{}).Lookup(
				context.Background(), placeOwner, placeID,
			)

			if !errors.Is(err, tt.wantErr) || (source.calls > 0) != tt.called {
				t.Fatalf("Lookup() = %v after %d calls to Nominatim, want %v (called: %v)", err, source.calls,
					tt.wantErr, tt.called)
			}
		})
	}
}

func TestPlaceHoursLookupCachesAndCounts(t *testing.T) {
	source := &fakeOSMSource{objects: []external.OSMObject{louvreObject(map[string]string{"opening_hours": "24/7"})}}
	calls := &fakeAPICalls{}
	service := newTestPlaceHours(source, &fakeHoursStore{row: louvreRow()}, &fakeCallCounter{}, calls)

	for range 2 {
		if _, err := service.Lookup(context.Background(), placeOwner, placeID); err != nil {
			t.Fatalf("Lookup() error = %v", err)
		}
	}

	if source.calls != 1 || !slices.Equal(calls.outcomes(), []APICallOutcome{APICallOK, APICallCacheHit}) {
		t.Fatalf("Nominatim called %d times, recorded %v; want one call, then the cache", source.calls,
			calls.outcomes())
	}
}

func TestPlaceHoursLookupWhenNominatimIsBusy(t *testing.T) {
	calls := &fakeAPICalls{}
	source := &fakeOSMSource{err: external.ErrBusy}

	_, err := newTestPlaceHours(source, &fakeHoursStore{row: louvreRow()}, &fakeCallCounter{}, calls).Lookup(
		context.Background(), placeOwner, placeID,
	)

	// Never sent: nothing to count against the service.
	if !errors.Is(err, ErrSearchUnavailable) || len(calls.outcomes()) != 0 {
		t.Fatalf("Lookup() = %v, recorded %v; want unavailable, nothing recorded", err, calls.outcomes())
	}
}
