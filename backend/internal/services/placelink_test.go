package services

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
)

const (
	testShortLink = "https://maps.app.goo.gl/AbC123"
	testLongLink  = "https://www.google.com/maps/place/Mus%C3%A9e+du+Louvre/@48.86,2.33,17z/" +
		"data=!4m6!3m5!8m2!3d48.8606!4d2.3376"
)

type fakeGoogleMaps struct {
	target string
	err    error
	asked  []string
}

func (f *fakeGoogleMaps) Resolve(_ context.Context, shortLink string) (string, error) {
	f.asked = append(f.asked, shortLink)
	return f.target, f.err
}

type fakeNameSearcher struct {
	places []FoundPlace
	err    error
	asked  []string
}

func (f *fakeNameSearcher) Search(_ context.Context, _ uuid.UUID, query string, _ external.Position, _ string) (
	[]FoundPlace,
	error,
) {
	f.asked = append(f.asked, query)
	return f.places, f.err
}

const testLinkDailyLimit = 100

func newTestPlaceLink(google *fakeGoogleMaps, places *fakeNameSearcher, calls *fakeAPICalls) *PlaceLinkService {
	return newTestPlaceLinkCounted(google, places, calls, &fakeCallCounter{})
}

func newTestPlaceLinkCounted(
	google *fakeGoogleMaps, places *fakeNameSearcher, calls *fakeAPICalls, counter *fakeCallCounter,
) *PlaceLinkService {
	return NewPlaceLinkService(
		google,
		places,
		calls,
		counter,
		PlaceLinkSettings{
			MaxLength:         2000,
			MatchRadiusMeters: 100,
			CacheTTL:          time.Hour,
			CacheMaxEntries:   10,
			Daily:             DailyLimit{Calls: testLinkDailyLimit, Window: 24 * time.Hour},
		},
		slog.New(slog.NewTextHandler(io.Discard, nil)),
	)
}

func TestPlaceLinkFind(t *testing.T) {
	foundLouvre := FoundPlace{
		Name: "Louvre", Address: "Rue de Rivoli, Paris", Latitude: 48.8607, Longitude: 2.3377, Country: "FR",
		Category: "visit",
	}
	tests := []struct {
		name   string
		text   string
		google *fakeGoogleMaps
		found  []FoundPlace
		want   LinkedPlace
	}{
		{
			name:   "a short link, completed by the place Photon finds there",
			text:   "Musée du Louvre " + testShortLink + "?g_st=ic",
			google: &fakeGoogleMaps{target: testLongLink},
			found:  []FoundPlace{foundLouvre},
			want: LinkedPlace{
				Name: "Musée du Louvre", Address: "Rue de Rivoli, Paris", Latitude: 48.8606, Longitude: 2.3376,
				Country: "FR", Category: "visit",
			},
		},
		{
			name:   "Photon's place of that name is too far: the link alone",
			text:   testLongLink,
			google: &fakeGoogleMaps{},
			found:  []FoundPlace{{Name: "Louvre", Latitude: 48.87, Longitude: 2.3376}},
			want:   LinkedPlace{Name: "Musée du Louvre", Latitude: 48.8606, Longitude: 2.3376},
		},
		{
			name:   "another name right there: the link alone",
			text:   testLongLink,
			google: &fakeGoogleMaps{},
			found:  []FoundPlace{{Name: "Café Marly", Latitude: 48.8606, Longitude: 2.3376}},
			want:   LinkedPlace{Name: "Musée du Louvre", Latitude: 48.8606, Longitude: 2.3376},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			searcher := &fakeNameSearcher{places: tt.found}
			service := newTestPlaceLink(tt.google, searcher, &fakeAPICalls{})

			place, err := service.Find(context.Background(), testSearcher, tt.text, "fr")

			if err != nil || place != tt.want {
				t.Fatalf("Find() = %+v, %v; want %+v", place, err, tt.want)
			}
		})
	}
}

func TestPlaceLinkFindsADroppedPinWithoutSearching(t *testing.T) {
	searcher := &fakeNameSearcher{}
	service := newTestPlaceLink(&fakeGoogleMaps{}, searcher, &fakeAPICalls{})

	place, err := service.Find(context.Background(), testSearcher, "https://maps.google.com/?q=48.8606,2.3376", "en")

	if err != nil || place != (LinkedPlace{Latitude: 48.8606, Longitude: 2.3376}) || len(searcher.asked) != 0 {
		t.Fatalf("Find() = %+v, %v, searched %v; want the position alone, no search", place, err, searcher.asked)
	}
}

func TestPlaceLinkKeepsTheLinkWhenPhotonFails(t *testing.T) {
	searcher := &fakeNameSearcher{err: ErrDailyLimit}
	service := newTestPlaceLink(&fakeGoogleMaps{}, searcher, &fakeAPICalls{})

	place, err := service.Find(context.Background(), testSearcher, testLongLink, "en")

	if err != nil || place.Name != "Musée du Louvre" || place.Category != "" {
		t.Fatalf("Find() = %+v, %v; want the link's name and position", place, err)
	}
}

func TestPlaceLinkCachesShortLinksAndCountsGoogle(t *testing.T) {
	google := &fakeGoogleMaps{target: testLongLink}
	calls := &fakeAPICalls{}
	service := newTestPlaceLink(google, &fakeNameSearcher{}, calls)

	for range 2 {
		if _, err := service.Find(context.Background(), testSearcher, testShortLink, "en"); err != nil {
			t.Fatalf("Find() error = %v", err)
		}
	}

	if len(google.asked) != 1 || google.asked[0] != testShortLink {
		t.Fatalf("Google asked %v, want the short link once", google.asked)
	}
	outcomes := calls.outcomes()
	if len(outcomes) != 2 || outcomes[0] != APICallOK || outcomes[1] != APICallCacheHit ||
		calls.calls[0].Service != APIServiceGoogleMaps || *calls.calls[0].UserID != testSearcher {
		t.Fatalf("counted %+v, want a call then a cache hit to Google Maps, for the account", calls.calls)
	}
}

func TestPlaceLinkRefusals(t *testing.T) {
	tests := []struct {
		name     string
		text     string
		language string
		google   *fakeGoogleMaps
		wantErr  error
	}{
		{name: "no link", text: "Louvre", wantErr: ErrInvalidLink},
		{name: "another site", text: "https://www.tripadvisor.fr/x", wantErr: ErrInvalidLink},
		{name: "a language the app lacks", text: testLongLink, language: "de", wantErr: ErrInvalidLink},
		{name: "a route", text: "https://www.google.com/maps/dir/Paris/Lyon", wantErr: ErrNotAPlace},
		{
			name:    "a short link leading off Google Maps",
			text:    testShortLink,
			google:  &fakeGoogleMaps{target: "https://evil.example/maps/place/x/@1,2"},
			wantErr: ErrNotAPlace,
		},
		{
			name:    "an expired short link",
			text:    testShortLink,
			google:  &fakeGoogleMaps{err: &external.StatusError{Status: 404, Err: external.ErrNotFound}},
			wantErr: ErrNotAPlace,
		},
		{
			name:    "Google not answering",
			text:    testShortLink,
			google:  &fakeGoogleMaps{err: errors.New("connection reset")},
			wantErr: ErrSearchUnavailable,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			google := tt.google
			if google == nil {
				google = &fakeGoogleMaps{}
			}
			language := tt.language
			if language == "" {
				language = "en"
			}
			service := newTestPlaceLink(google, &fakeNameSearcher{}, &fakeAPICalls{})

			_, err := service.Find(context.Background(), testSearcher, tt.text, language)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Find() error = %v, want %v", err, tt.wantErr)
			}
		})
	}
}

func TestPlaceLinkDailyLimit(t *testing.T) {
	google := &fakeGoogleMaps{target: testLongLink}
	counter := &fakeCallCounter{count: testLinkDailyLimit}
	service := newTestPlaceLinkCounted(google, &fakeNameSearcher{}, &fakeAPICalls{}, counter)

	_, err := service.Find(context.Background(), testSearcher, testShortLink, "en")

	if !errors.Is(err, ErrDailyLimit) || len(google.asked) != 0 {
		t.Fatalf("Find() error = %v after %d calls, want ErrDailyLimit without a call", err, len(google.asked))
	}
	if counter.got.UserID == nil || *counter.got.UserID != testSearcher || counter.got.Service != "google_maps" {
		t.Fatalf("counted %+v, want the account's calls to Google Maps", counter.got)
	}

	// A long link needs no call: no limit.
	if _, err := service.Find(context.Background(), testSearcher, testLongLink, "en"); err != nil {
		t.Fatalf("Find(long link) error = %v, want the place", err)
	}
}
