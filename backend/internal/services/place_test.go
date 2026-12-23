package services

import (
	"context"
	"errors"
	"math"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

const (
	testPlaceNameMaxLength    = 10
	testPlaceAddressMaxLength = 30
	testPlaceCityMaxLength    = 10
	testPlaceWebsiteMaxLength = 40
	testPlaceNotesMaxLength   = 20
	testPlacePhoneMaxLength   = 20
	testPlacePriceMaxCents    = 100_000
)

var (
	placeOwner = uuid.New()
	placeID    = uuid.New()
	placeRow   = models.ListPlacesRow{
		ID:          placeID,
		CountryCode: "FR",
		Name:        "Fourvière",
		Category:    "visit",
		MustDo:      true,
		Latitude:    45.7623,
		Longitude:   4.8227,
		CreatedAt:   time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC),
		UpdatedAt:   time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC),
	}
)

// fakePlaceStore records what it is asked and answers rows, found or deleted; err fails every call. GetOwnPlace
// answers placeRow with timeZone.
type fakePlaceStore struct {
	rows      []models.ListPlacesRow
	found     bool
	deleted   int64
	err       error
	timeZone  *string
	calls     int
	gotList   models.ListPlacesParams
	gotCreate models.CreatePlaceParams
	gotUpdate models.UpdatePlaceParams
	gotDelete models.DeletePlaceParams
	gotGet    models.GetPlaceParams
	gotHours  models.SetPlaceHoursParams
}

func (f *fakePlaceStore) ListPlaces(_ context.Context, arg models.ListPlacesParams) ([]models.ListPlacesRow, error) {
	f.calls++
	f.gotList = arg
	return f.rows, f.err
}

func (f *fakePlaceStore) ListAllPlaces(_ context.Context, userID uuid.UUID) ([]models.ListAllPlacesRow, error) {
	f.calls++
	f.gotList = models.ListPlacesParams{UserID: userID}
	rows := make([]models.ListAllPlacesRow, len(f.rows))
	for i, row := range f.rows {
		rows[i] = models.ListAllPlacesRow(row)
	}
	return rows, f.err
}

func (f *fakePlaceStore) CreatePlace(_ context.Context, arg models.CreatePlaceParams) (models.CreatePlaceRow, error) {
	f.calls++
	f.gotCreate = arg
	return models.CreatePlaceRow(placeRow), f.err
}

func (f *fakePlaceStore) UpdateOwnPlace(
	_ context.Context,
	arg models.UpdatePlaceParams,
) (models.UpdatePlaceRow, bool, error) {
	f.calls++
	f.gotUpdate = arg
	return models.UpdatePlaceRow(placeRow), f.found, f.err
}

func (f *fakePlaceStore) DeletePlace(_ context.Context, arg models.DeletePlaceParams) (int64, error) {
	f.calls++
	f.gotDelete = arg
	return f.deleted, f.err
}

func (f *fakePlaceStore) GetOwnPlace(
	_ context.Context,
	arg models.GetPlaceParams,
) (models.GetPlaceRow, bool, error) {
	f.calls++
	f.gotGet = arg
	row := placeRow
	row.TimeZone = f.timeZone
	return models.GetPlaceRow(row), f.found, f.err
}

func (f *fakePlaceStore) SetOwnPlaceHours(
	_ context.Context,
	arg models.SetPlaceHoursParams,
) (models.SetPlaceHoursRow, bool, error) {
	f.calls++
	f.gotHours = arg
	return models.SetPlaceHoursRow(placeRow), f.found, f.err
}

// fakeTimeZones answers zone for any position, or err, and records the last position asked.
type fakeTimeZones struct {
	zone                string
	err                 error
	calls               int
	latitude, longitude float64
}

func (z *fakeTimeZones) TimeZoneAt(latitude, longitude float64) (string, error) {
	z.calls++
	z.latitude, z.longitude = latitude, longitude
	return z.zone, z.err
}

func newTestPlaceService(store *fakePlaceStore) *PlaceService {
	return newTestPlaceServiceWithZones(store, &fakeTimeZones{zone: "Europe/Paris"})
}

func newTestPlaceServiceWithZones(store *fakePlaceStore, timeZones *fakeTimeZones) *PlaceService {
	return NewPlaceService(store, fakeCatalog{"FR": {}}, PlaceLimits{
		Name:       testPlaceNameMaxLength,
		Address:    testPlaceAddressMaxLength,
		City:       testPlaceCityMaxLength,
		Website:    testPlaceWebsiteMaxLength,
		Notes:      testPlaceNotesMaxLength,
		Phone:      testPlacePhoneMaxLength,
		PriceCents: testPlacePriceMaxCents,
	}, timeZones)
}

// priced sets a new place's price.
func priced(cents int64, currency string) func(*NewPlace) {
	return func(p *NewPlace) { p.PriceCents, p.PriceCurrency = &cents, &currency }
}

func ptr[T any](value T) *T {
	return &value
}

func TestPlaceServiceList(t *testing.T) {
	store := &fakePlaceStore{rows: []models.ListPlacesRow{placeRow}}

	places, err := newTestPlaceService(store).List(context.Background(), placeOwner, "FR")

	if err != nil || len(places) != 1 {
		t.Fatalf("List() = %+v, %v; want one place", places, err)
	}
	if got := places[0]; got.ID != placeID || got.Country != "FR" || got.Name != "Fourvière" || !got.MustDo ||
		got.Latitude != placeRow.Latitude || got.Longitude != placeRow.Longitude {
		t.Fatalf("place = %+v, want the row's fields", got)
	}
	if store.gotList != (models.ListPlacesParams{UserID: placeOwner, CountryCode: "FR"}) {
		t.Fatalf("store asked for %+v, want the user's places in FR", store.gotList)
	}
}

func TestPlaceServiceListAll(t *testing.T) {
	store := &fakePlaceStore{rows: []models.ListPlacesRow{placeRow}}

	places, err := newTestPlaceService(store).ListAll(context.Background(), placeOwner)

	if err != nil || len(places) != 1 || places[0].ID != placeID || store.gotList.UserID != placeOwner {
		t.Fatalf("ListAll() = %+v, %v for %v; want the user's place", places, err, store.gotList.UserID)
	}
}

func TestPlaceServiceListWithoutPlaces(t *testing.T) {
	places, err := newTestPlaceService(&fakePlaceStore{}).List(context.Background(), placeOwner, "FR")

	// An empty list, not nil: the API answers [] rather than null.
	if err != nil || places == nil || len(places) != 0 {
		t.Fatalf("List() = %#v, %v; want an empty list", places, err)
	}
}

func TestPlaceServiceListErrors(t *testing.T) {
	store := &fakePlaceStore{}
	if _, err := newTestPlaceService(store).List(context.Background(), placeOwner, "ZZ"); !errors.Is(
		err,
		ErrCountryNotFound,
	) || store.calls != 0 {
		t.Fatalf("List(ZZ) = %v after %d calls, want ErrCountryNotFound without asking the store", err, store.calls)
	}

	failing := &fakePlaceStore{err: errors.New("connection reset")}
	if _, err := newTestPlaceService(failing).List(context.Background(), placeOwner, "FR"); err == nil {
		t.Fatal("List() = nil error, want the store's error")
	}
}

func TestPlaceServiceCreate(t *testing.T) {
	store := &fakePlaceStore{}

	place, err := newTestPlaceService(store).Create(context.Background(), placeOwner, NewPlace{
		Country:   "FR",
		Name:      "  Fourvière ",
		Category:  "visit",
		MustDo:    true,
		Latitude:  45.7623,
		Longitude: 4.8227,
	})

	if err != nil || place.ID != placeID {
		t.Fatalf("Create() = %+v, %v; want the saved place", place, err)
	}
	want := models.CreatePlaceParams{
		UserID:      placeOwner,
		CountryCode: "FR",
		Name:        "Fourvière",
		Category:    "visit",
		MustDo:      true,
		Latitude:    45.7623,
		Longitude:   4.8227,
		TimeZone:    store.gotCreate.TimeZone,
		// Never nil: the column is NOT NULL.
		PaymentMethods: []string{},
	}
	if !samePointee(store.gotCreate.TimeZone, ptr("Europe/Paris")) || !reflect.DeepEqual(store.gotCreate, want) {
		t.Fatalf("store got %+v, want %+v (name trimmed)", store.gotCreate, want)
	}
}

func TestPlaceServiceCreateRefusesInvalidPlaces(t *testing.T) {
	valid := NewPlace{Country: "FR", Name: "Fourvière", Category: "visit", Latitude: 45.76, Longitude: 4.82}
	tests := []struct {
		name   string
		change func(*NewPlace)
	}{
		{name: "unknown country", change: func(p *NewPlace) { p.Country = "ZZ" }},
		{name: "blank name", change: func(p *NewPlace) { p.Name = "   " }},
		{name: "name of NUL characters only", change: func(p *NewPlace) { p.Name = "\x00 \x00" }},
		{name: "name too long", change: func(p *NewPlace) { p.Name = strings.Repeat("é", testPlaceNameMaxLength+1) }},
		{name: "unknown category", change: func(p *NewPlace) { p.Category = "museum" }},
		{name: "latitude past the pole", change: func(p *NewPlace) { p.Latitude = 90.5 }},
		{name: "longitude out of range", change: func(p *NewPlace) { p.Longitude = -180.5 }},
		{name: "not a number", change: func(p *NewPlace) { p.Latitude = math.NaN() }},
		{
			name:   "address too long",
			change: func(p *NewPlace) { p.Address = strings.Repeat("a", testPlaceAddressMaxLength+1) },
		},
		{name: "town too long", change: func(p *NewPlace) { p.City = strings.Repeat("a", testPlaceCityMaxLength+1) }},
		{name: "price without its currency", change: func(p *NewPlace) { p.PriceCents = ptr[int64](100) }},
		{name: "currency without its price", change: func(p *NewPlace) { p.PriceCurrency = ptr("EUR") }},
		{name: "negative price", change: priced(-1, "EUR")},
		{name: "price too high", change: priced(testPlacePriceMaxCents+1, "EUR")},
		{name: "currency in lower case", change: priced(1, "eur")},
		{name: "script for a website", change: func(p *NewPlace) { p.Website = "javascript:alert(1)" }},
		{name: "website not on the web", change: func(p *NewPlace) { p.Website = "ftp://example.com" }},
		{name: "website without a host", change: func(p *NewPlace) { p.Website = "https://" }},
		{name: "website without a scheme", change: func(p *NewPlace) { p.Website = "example.com" }},
		{
			name: "website too long",
			change: func(p *NewPlace) {
				p.Website = "https://example.com/" + strings.Repeat("a", testPlaceWebsiteMaxLength)
			},
		},
		{
			name:   "notes too long",
			change: func(p *NewPlace) { p.Notes = strings.Repeat("é", testPlaceNotesMaxLength+1) },
		},
		{name: "unknown OpenStreetMap object", change: func(p *NewPlace) { p.OSMRef = "area/12" }},
		{name: "phone with letters", change: func(p *NewPlace) { p.Phone = "call 0123" }},
		{name: "phone of two digits", change: func(p *NewPlace) { p.Phone = "+1 2" }},
		{
			name:   "phone too long",
			change: func(p *NewPlace) { p.Phone = strings.Repeat("1", testPlacePhoneMaxLength+1) },
		},
		{
			name:   "unknown means of payment",
			change: func(p *NewPlace) { p.PaymentMethods = []string{"card", "bitcoin"} },
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			place := valid
			tt.change(&place)
			store := &fakePlaceStore{}

			_, err := newTestPlaceService(store).Create(context.Background(), placeOwner, place)

			if !errors.Is(err, ErrInvalidPlace) || store.calls != 0 {
				t.Fatalf("Create() = %v after %d calls, want ErrInvalidPlace without saving", err, store.calls)
			}
		})
	}
}

// The address and its town are kept trimmed, and none at all rather than empty.
func TestPlaceServiceCreateWithAnAddress(t *testing.T) {
	tests := []struct {
		name, address, city   string
		wantAddress, wantCity *string
	}{
		{name: "known", address: " 12 Rue Mercière, Lyon ", city: "Lyon", wantAddress: ptr("12 Rue Mercière, Lyon"),
			wantCity: ptr("Lyon")},
		{name: "unknown", address: "  ", city: ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakePlaceStore{}
			place := NewPlace{
				Country: "FR", Name: "Chez Paul", Category: "other", Latitude: 45.76, Longitude: 4.83,
				Address: tt.address, City: tt.city,
			}

			if _, err := newTestPlaceService(store).Create(context.Background(), placeOwner, place); err != nil {
				t.Fatalf("Create() = %v, want the place saved", err)
			}
			got := store.gotCreate
			if !samePointee(got.Address, tt.wantAddress) || !samePointee(got.City, tt.wantCity) {
				t.Fatalf("saved address %v, town %v; want %v, %v", store.gotCreate.Address, store.gotCreate.City,
					tt.wantAddress, tt.wantCity)
			}
		})
	}
}

func samePointee(got, want *string) bool {
	return (got == nil) == (want == nil) && (got == nil || *got == *want)
}

func TestPlaceServiceCreateWithDetails(t *testing.T) {
	store := &fakePlaceStore{}
	place := NewPlace{
		Country: "FR", Name: "Louvre", Category: "visit", Latitude: 48.86, Longitude: 2.34,
		PriceCents: ptr[int64](2200), PriceCurrency: ptr("EUR"), Website: " https://www.louvre.fr ",
		Notes: " Book a slot\n ", OSMRef: "way/24237451",
	}

	if _, err := newTestPlaceService(store).Create(context.Background(), placeOwner, place); err != nil {
		t.Fatalf("Create() = %v, want the place saved", err)
	}
	got := store.gotCreate
	if got.PriceCents == nil || *got.PriceCents != 2200 || !samePointee(got.PriceCurrency, ptr("EUR")) ||
		!samePointee(got.Website, ptr("https://www.louvre.fr")) || !samePointee(got.Notes, ptr("Book a slot")) ||
		!samePointee(got.OsmRef, ptr("way/24237451")) {
		t.Fatalf("store got %+v, want the details, trimmed", got)
	}
}

// Free is a price: 0 is kept, not taken for none.
func TestPlaceServiceCreateAcceptsAFreePlace(t *testing.T) {
	store := &fakePlaceStore{}
	place := NewPlace{
		Country: "FR", Name: "Calanques", Category: "nature", Latitude: 43.21, Longitude: 5.45,
		PriceCents: ptr[int64](0), PriceCurrency: ptr("EUR"),
	}

	if _, err := newTestPlaceService(store).Create(context.Background(), placeOwner, place); err != nil ||
		store.gotCreate.PriceCents == nil || *store.gotCreate.PriceCents != 0 {
		t.Fatalf("Create() = %v, store got price %v; want 0 saved", err, store.gotCreate.PriceCents)
	}
}

func TestPlaceServiceReadsTheDetails(t *testing.T) {
	row := placeRow
	row.PriceCents, row.PriceCurrency = ptr[int64](2200), ptr("EUR")
	row.Website, row.Notes = ptr("https://www.louvre.fr"), ptr("Book a slot")
	row.HoursStatus, row.TimeZone = ptr("found"), ptr("Europe/Paris")
	row.Hours = []byte(`{"days":[[{"opens":"09:00","closes":"18:00"}],[],[],[],[],[],[]]}`)
	store := &fakePlaceStore{rows: []models.ListPlacesRow{row}}

	places, err := newTestPlaceService(store).List(context.Background(), placeOwner, "FR")

	if err != nil || len(places) != 1 {
		t.Fatalf("List() = %+v, %v; want one place", places, err)
	}
	got := places[0]
	if got.Price == nil || *got.Price != (Price{Cents: 2200, Currency: "EUR"}) ||
		got.Website != "https://www.louvre.fr" || got.Notes != "Book a slot" || got.HoursStatus != "found" ||
		got.TimeZone != "Europe/Paris" {
		t.Fatalf("place = %+v, want the row's details", got)
	}
	monday := TimeRange{Opens: "09:00", Closes: "18:00"}
	if got.Hours == nil || len(got.Hours.Days[0]) != 1 || got.Hours.Days[0][0] != monday {
		t.Fatalf("hours = %+v, want Monday 09:00 to 18:00", got.Hours)
	}

	row.Hours = []byte(`not json`)
	broken := &fakePlaceStore{rows: []models.ListPlacesRow{row}}
	if _, err := newTestPlaceService(broken).List(context.Background(), placeOwner, "FR"); err == nil {
		t.Fatal("List() of unreadable hours = nil error, want an error")
	}
}

func TestPlaceServiceCreateRemovesNULCharacters(t *testing.T) {
	store := &fakePlaceStore{}
	place := NewPlace{Country: "FR", Name: "Fourvi\x00ère", Category: "visit", Latitude: 45.76, Longitude: 4.82}

	if _, err := newTestPlaceService(store).Create(context.Background(), placeOwner, place); err != nil {
		t.Fatalf("Create() = %v, want the place saved", err)
	}
	if store.gotCreate.Name != "Fourvière" {
		t.Fatalf("saved name = %q, want %q", store.gotCreate.Name, "Fourvière")
	}
}

func TestPlaceServiceCreateAcceptsALongNameInCharacters(t *testing.T) {
	// Ten characters, twenty bytes: the limit counts characters.
	name := strings.Repeat("é", testPlaceNameMaxLength)
	place := NewPlace{Country: "FR", Name: name, Category: "food", Latitude: 0, Longitude: 0}

	if _, err := newTestPlaceService(&fakePlaceStore{}).Create(context.Background(), placeOwner, place); err != nil {
		t.Fatalf("Create() = %v, want a name at the limit accepted", err)
	}
}

func TestPlaceServiceUpdate(t *testing.T) {
	store := &fakePlaceStore{found: true}

	place, err := newTestPlaceService(store).Update(context.Background(), placeOwner, placeID, PlaceChanges{
		Name:      ptr(" Basilique "),
		Visited:   ptr(true),
		Latitude:  ptr(45.76),
		Longitude: ptr(4.82),
	})

	if err != nil || place.ID != placeID {
		t.Fatalf("Update() = %+v, %v; want the saved place", place, err)
	}
	got := store.gotUpdate
	if got.ID != placeID || got.UserID != placeOwner {
		t.Fatalf("store asked for place %v of %v, want the place of its owner", got.ID, got.UserID)
	}
	if got.Name == nil || *got.Name != "Basilique" || got.Visited == nil || !*got.Visited ||
		got.Latitude == nil || got.Longitude == nil {
		t.Fatalf("store got %+v, want the trimmed name, visited and the position", got)
	}
	if got.Category != nil || got.MustDo != nil || got.Address != nil || got.City != nil {
		t.Fatalf("store got %+v, want the fields not sent left as they are (nil)", got)
	}
}

// Moved where nothing is known: the address and its town are sent empty, which clears them.
func TestPlaceServiceUpdateClearsTheAddress(t *testing.T) {
	store := &fakePlaceStore{found: true}

	_, err := newTestPlaceService(store).Update(context.Background(), placeOwner, placeID, PlaceChanges{
		Latitude:  ptr(43.2),
		Longitude: ptr(5.3),
		Address:   ptr(""),
		City:      ptr(" "),
	})

	if err != nil || !samePointee(store.gotUpdate.Address, ptr("")) || !samePointee(store.gotUpdate.City, ptr("")) {
		t.Fatalf("Update() = %v, store got %+v; want an empty address and town", err, store.gotUpdate)
	}
}

func TestPlaceServiceUpdateDetails(t *testing.T) {
	tests := []struct {
		name                      string
		changes                   PlaceChanges
		wantCents                 *int64
		wantCurrency, wantWebsite *string
		wantNotes                 *string
	}{
		{
			name:         "set",
			changes:      PlaceChanges{PriceCents: ptr[int64](1500), PriceCurrency: ptr("JPY"), Notes: ptr(" Late ")},
			wantCents:    ptr[int64](1500),
			wantCurrency: ptr("JPY"),
			wantNotes:    ptr("Late"),
		},
		{
			// An empty currency without an amount, an empty website or notes: the query clears them.
			name:         "cleared",
			changes:      PlaceChanges{PriceCurrency: ptr(""), Website: ptr(" "), Notes: ptr("")},
			wantCurrency: ptr(""),
			wantWebsite:  ptr(""),
			wantNotes:    ptr(""),
		},
		{name: "left as they are", changes: PlaceChanges{Visited: ptr(true)}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakePlaceStore{found: true}

			service := newTestPlaceService(store)
			if _, err := service.Update(context.Background(), placeOwner, placeID, tt.changes); err != nil {
				t.Fatalf("Update() = %v, want the place saved", err)
			}
			got := store.gotUpdate
			sameCents := (got.PriceCents == nil) == (tt.wantCents == nil) &&
				(got.PriceCents == nil || *got.PriceCents == *tt.wantCents)
			if !sameCents || !samePointee(got.PriceCurrency, tt.wantCurrency) ||
				!samePointee(got.Website, tt.wantWebsite) ||
				!samePointee(got.Notes, tt.wantNotes) {
				t.Fatalf("store got %+v, want price %v %v, website %v, notes %v", got, tt.wantCents, tt.wantCurrency,
					tt.wantWebsite, tt.wantNotes)
			}
		})
	}
}

func TestPlaceServiceUpdateErrors(t *testing.T) {
	tests := []struct {
		name    string
		changes PlaceChanges
		store   *fakePlaceStore
		wantErr error
		saved   bool
	}{
		{name: "blank name", changes: PlaceChanges{Name: ptr(" ")}, wantErr: ErrInvalidPlace},
		{name: "unknown category", changes: PlaceChanges{Category: ptr("museum")}, wantErr: ErrInvalidPlace},
		{name: "latitude alone", changes: PlaceChanges{Latitude: ptr(45.76)}, wantErr: ErrInvalidPlace},
		{name: "longitude alone", changes: PlaceChanges{Longitude: ptr(4.82)}, wantErr: ErrInvalidPlace},
		{name: "address without its town", changes: PlaceChanges{Address: ptr("Lyon")}, wantErr: ErrInvalidPlace},
		{
			name:    "address too long",
			changes: PlaceChanges{Address: ptr(strings.Repeat("a", testPlaceAddressMaxLength+1)), City: ptr("")},
			wantErr: ErrInvalidPlace,
		},
		{
			name:    "position out of range",
			changes: PlaceChanges{Latitude: ptr(91.0), Longitude: ptr(4.82)},
			wantErr: ErrInvalidPlace,
		},
		{
			name:    "price without its currency",
			changes: PlaceChanges{PriceCents: ptr[int64](100)},
			wantErr: ErrInvalidPlace,
		},
		{
			name:    "currency without its price",
			changes: PlaceChanges{PriceCurrency: ptr("EUR")},
			wantErr: ErrInvalidPlace,
		},
		{
			name:    "price cleared with an amount",
			changes: PlaceChanges{PriceCents: ptr[int64](100), PriceCurrency: ptr("")},
			wantErr: ErrInvalidPlace,
		},
		{
			name:    "script for a website",
			changes: PlaceChanges{Website: ptr("javascript:alert(1)")},
			wantErr: ErrInvalidPlace,
		},
		{
			name:    "notes too long",
			changes: PlaceChanges{Notes: ptr(strings.Repeat("a", testPlaceNotesMaxLength+1))},
			wantErr: ErrInvalidPlace,
		},
		{
			// The store finds no place of this user with this ID: unknown, or someone else's.
			name:    "place of another user",
			changes: PlaceChanges{Visited: ptr(true)},
			store:   &fakePlaceStore{found: false},
			wantErr: ErrPlaceNotFound,
			saved:   true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := tt.store
			if store == nil {
				store = &fakePlaceStore{found: true}
			}

			_, err := newTestPlaceService(store).Update(context.Background(), placeOwner, placeID, tt.changes)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Update() = %v, want %v", err, tt.wantErr)
			}
			if saved := store.calls > 0; saved != tt.saved {
				t.Fatalf("store called = %v, want %v", saved, tt.saved)
			}
		})
	}
}

func TestPlaceServiceDelete(t *testing.T) {
	store := &fakePlaceStore{deleted: 1}
	if err := newTestPlaceService(store).Delete(context.Background(), placeOwner, placeID); err != nil {
		t.Fatalf("Delete() = %v, want nil", err)
	}
	if store.gotDelete != (models.DeletePlaceParams{ID: placeID, UserID: placeOwner}) {
		t.Fatalf("store got %+v, want the place of its owner", store.gotDelete)
	}

	// Nothing deleted: no place of this user with this ID, whether unknown or someone else's.
	if err := newTestPlaceService(&fakePlaceStore{}).Delete(context.Background(), placeOwner, placeID); !errors.Is(
		err,
		ErrPlaceNotFound,
	) {
		t.Fatalf("Delete() = %v, want ErrPlaceNotFound", err)
	}

	failing := &fakePlaceStore{err: errors.New("connection reset")}
	if err := newTestPlaceService(failing).Delete(context.Background(), placeOwner, placeID); err == nil ||
		errors.Is(err, ErrPlaceNotFound) {
		t.Fatalf("Delete() = %v, want the store's error", err)
	}
}

func TestPlaceServiceTimeZones(t *testing.T) {
	zones := &fakeTimeZones{zone: "America/Martinique"}
	store := &fakePlaceStore{found: true}
	service := newTestPlaceServiceWithZones(store, zones)

	visited := PlaceChanges{Visited: ptr(true)}
	if _, err := service.Update(context.Background(), placeOwner, placeID, visited); err != nil ||
		zones.calls != 0 || store.gotUpdate.TimeZone != nil {
		t.Fatalf("Update() without moving = %v, %d lookups, zone %v; want the zone left as it is", err, zones.calls,
			store.gotUpdate.TimeZone)
	}
	moved := PlaceChanges{Latitude: ptr(14.6), Longitude: ptr(-61.07)}
	if _, err := service.Update(context.Background(), placeOwner, placeID, moved); err != nil ||
		zones.latitude != 14.6 || zones.longitude != -61.07 ||
		!samePointee(store.gotUpdate.TimeZone, ptr("America/Martinique")) {
		t.Fatalf("Update() moving = %v, zone %v asked at %v,%v; want the new position's zone", err,
			store.gotUpdate.TimeZone, zones.latitude, zones.longitude)
	}

	// Out at sea: no zone, and the query keeps the one it has.
	zones.zone = ""
	if _, err := service.Update(context.Background(), placeOwner, placeID, moved); err != nil ||
		store.gotUpdate.TimeZone != nil {
		t.Fatalf("Update() moving out at sea = %v, zone %v; want none sent", err, store.gotUpdate.TimeZone)
	}

	failing := newTestPlaceServiceWithZones(&fakePlaceStore{}, &fakeTimeZones{err: errors.New("no data")})
	valid := NewPlace{Country: "FR", Name: "Fourvière", Category: "visit", Latitude: 45.76, Longitude: 4.82}
	if _, err := failing.Create(context.Background(), placeOwner, valid); err == nil {
		t.Fatal("Create() with no time zones = nil error, want the finder's error")
	}
}

// between is an opening range.
func between(opens, closes string) TimeRange {
	return TimeRange{Opens: opens, Closes: closes}
}

// fullWeek is seven days of the same ranges.
func fullWeek(ranges ...TimeRange) [][]TimeRange {
	days := make([][]TimeRange, 7)
	for day := range days {
		days[day] = ranges
	}
	return days
}

func TestPlaceServiceSetHours(t *testing.T) {
	store := &fakePlaceStore{found: true, timeZone: ptr("Europe/Paris")}
	zones := &fakeTimeZones{zone: "Europe/Madrid"}
	days := fullWeek(between("12:00", "14:30"), between("19:00", "23:00"))
	days[6] = nil

	place, err := newTestPlaceServiceWithZones(store, zones).SetHours(context.Background(), placeOwner, placeID, days)

	if err != nil || place.ID != placeID {
		t.Fatalf("SetHours() = %+v, %v; want the saved place", place, err)
	}
	got := store.gotHours
	if store.gotGet != (models.GetPlaceParams{ID: placeID, UserID: placeOwner}) || got.ID != placeID ||
		got.UserID != placeOwner {
		t.Fatalf("store asked for %+v then %v of %v, want the place of its owner", store.gotGet, got.ID, got.UserID)
	}
	if !samePointee(got.HoursStatus, ptr("manual")) || !samePointee(got.TimeZone, ptr("Europe/Paris")) ||
		zones.calls != 0 {
		t.Fatalf("store got status %v, zone %v after %d lookups; want manual and the place's own zone",
			got.HoursStatus, got.TimeZone, zones.calls)
	}
	want := `{"days":[` + strings.Repeat(
		`[{"opens":"12:00","closes":"14:30"},{"opens":"19:00","closes":"23:00"}],`, 6) + `[]]}`
	if string(got.Hours) != want {
		t.Fatalf("store got hours %s, want %s (Sunday closed as [])", got.Hours, want)
	}
}

// A place saved before time zones were kept gets its own with its hours.
func TestPlaceServiceSetHoursFindsTheTimeZone(t *testing.T) {
	store := &fakePlaceStore{found: true}
	zones := &fakeTimeZones{zone: "Europe/Paris"}
	days := fullWeek(between("09:00", "18:00"))

	if _, err := newTestPlaceServiceWithZones(store, zones).SetHours(
		context.Background(), placeOwner, placeID, days,
	); err != nil || zones.latitude != placeRow.Latitude || !samePointee(store.gotHours.TimeZone, ptr("Europe/Paris")) {
		t.Fatalf("SetHours() = %v, zone %v; want the zone of the place's position", err, store.gotHours.TimeZone)
	}
}

func TestPlaceServiceSetHoursErrors(t *testing.T) {
	nineToSix := between("09:00", "18:00")
	tests := []struct {
		name    string
		days    [][]TimeRange
		store   *fakePlaceStore
		wantErr error
	}{
		{name: "six days", days: fullWeek(nineToSix)[:6], wantErr: ErrInvalidPlace},
		{
			name: "three ranges a day",
			days: fullWeek(
				between("08:00", "10:00"), between("12:00", "14:00"),
				between("18:00", "20:00"),
			),
			wantErr: ErrInvalidPlace,
		},
		{name: "not a time", days: fullWeek(between("9h", "18:00")), wantErr: ErrInvalidPlace},
		{name: "opening at 24:00", days: fullWeek(between("24:00", "02:00")), wantErr: ErrInvalidPlace},
		{name: "closing past 24:00", days: fullWeek(between("22:00", "26:00")), wantErr: ErrInvalidPlace},
		{name: "minutes past 59", days: fullWeek(between("09:60", "18:00")), wantErr: ErrInvalidPlace},
		{name: "empty range", days: fullWeek(between("09:00", "09:00")), wantErr: ErrInvalidPlace},
		{
			name:    "ranges overlapping",
			days:    fullWeek(between("09:00", "14:00"), between("12:00", "18:00")),
			wantErr: ErrInvalidPlace,
		},
		{
			name:    "ranges out of order",
			days:    fullWeek(between("19:00", "23:00"), between("12:00", "14:00")),
			wantErr: ErrInvalidPlace,
		},
		{
			// Only the last range may end the next day.
			name:    "first range past midnight",
			days:    fullWeek(between("22:00", "02:00"), between("10:00", "12:00")),
			wantErr: ErrInvalidPlace,
		},
		{
			name:    "place of another user",
			days:    fullWeek(nineToSix),
			store:   &fakePlaceStore{found: false},
			wantErr: ErrPlaceNotFound,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := tt.store
			if store == nil {
				store = &fakePlaceStore{found: true}
			}

			_, err := newTestPlaceService(store).SetHours(context.Background(), placeOwner, placeID, tt.days)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("SetHours() = %v, want %v", err, tt.wantErr)
			}
			if store.gotHours.ID != uuid.Nil {
				t.Fatalf("store saved %+v, want nothing saved", store.gotHours)
			}
		})
	}
}

func TestPlaceServiceSetHoursAccepts(t *testing.T) {
	for name, days := range map[string][][]TimeRange{
		"all day":                         fullWeek(between("00:00", "24:00")),
		"until the next day":              fullWeek(between("23:00", "06:00")),
		"lunch, then the night":           fullWeek(between("12:00", "14:00"), between("20:00", "02:00")),
		"closed every day":                fullWeek(),
		"second range at the first's end": fullWeek(between("09:00", "12:00"), between("12:00", "18:00")),
	} {
		t.Run(name, func(t *testing.T) {
			store := &fakePlaceStore{found: true, timeZone: ptr("Europe/Paris")}
			service := newTestPlaceService(store)
			if _, err := service.SetHours(context.Background(), placeOwner, placeID, days); err != nil {
				t.Fatalf("SetHours() = %v, want the hours saved", err)
			}
		})
	}
}

func TestPlaceServiceDeleteHours(t *testing.T) {
	store := &fakePlaceStore{found: true}
	if _, err := newTestPlaceService(store).DeleteHours(context.Background(), placeOwner, placeID); err != nil {
		t.Fatalf("DeleteHours() = %v, want nil", err)
	}
	if got := store.gotHours; got.ID != placeID || got.UserID != placeOwner || got.Hours != nil ||
		got.HoursStatus != nil || got.TimeZone != nil {
		t.Fatalf("store got %+v, want the hours and their status cleared, the zone kept", got)
	}

	_, err := newTestPlaceService(&fakePlaceStore{}).DeleteHours(context.Background(), placeOwner, placeID)
	if !errors.Is(err, ErrPlaceNotFound) {
		t.Fatalf("DeleteHours() of another user's place = %v, want ErrPlaceNotFound", err)
	}
}

func TestPlaceServiceKeepsPhoneAndPaymentMethods(t *testing.T) {
	store := &fakePlaceStore{found: true}
	service := newTestPlaceService(store)

	_, err := service.Create(context.Background(), placeOwner, NewPlace{
		Country: "FR", Name: "Fourvière", Category: "visit", Latitude: 45.76, Longitude: 4.82,
		Phone: " +33 4 78 25 13 01 ", PaymentMethods: []string{"cash", "card", "cash"},
	})

	if err != nil || !samePointee(store.gotCreate.Phone, ptr("+33 4 78 25 13 01")) ||
		!slices.Equal(store.gotCreate.PaymentMethods, []string{"card", "cash"}) {
		t.Fatalf("Create() = %v, store got phone %v, payment %v; want them trimmed and in order", err,
			store.gotCreate.Phone, store.gotCreate.PaymentMethods)
	}

	_, err = service.Update(context.Background(), placeOwner, placeID, PlaceChanges{
		Phone: ptr(""), PaymentMethods: ptr([]string{}),
	})

	got := store.gotUpdate
	if err != nil || !samePointee(got.Phone, ptr("")) || got.PaymentMethods == nil || len(got.PaymentMethods) != 0 {
		t.Fatalf("Update() = %v, store got phone %v, payment %#v; want both cleared", err, got.Phone,
			got.PaymentMethods)
	}

	_, err = service.Update(context.Background(), placeOwner, placeID, PlaceChanges{Name: ptr("Fourvière")})
	if err != nil || store.gotUpdate.PaymentMethods != nil || store.gotUpdate.Phone != nil {
		t.Fatalf("Update(name) = %v, store got %+v; want the phone and payment left alone", err, store.gotUpdate)
	}
}
