package models_test

import (
	"context"
	"math"
	"testing"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// coordinatesTolerance allows for the float rounding of PostGIS, far below a millimeter.
const coordinatesTolerance = 1e-9

func TestListAllPlaces(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	bob := createTestUser(t, queries, "bob@example.com")
	alice := createTestUser(t, queries, "alice@example.com")
	add := func(user uuid.UUID, country, name string) uuid.UUID {
		t.Helper()
		place, err := queries.CreatePlace(ctx, models.CreatePlaceParams{
			UserID: user, CountryCode: country, Name: name, Category: "visit", Latitude: 45, Longitude: 5,
		})
		if err != nil {
			t.Fatalf("create place: %v", err)
		}
		return place.ID
	}
	lyon := add(bob, "FR", "Fourvière")
	lisbon := add(bob, "PT", "Belém")
	paris := add(bob, "FR", "Orsay")
	add(alice, "FR", "Louvre")

	places, err := queries.ListAllPlaces(ctx, bob)

	if err != nil || len(places) != 3 {
		t.Fatalf("ListAllPlaces(bob) = %+v, %v; want bob's three places", places, err)
	}
	// By country, then oldest first: not Alice's.
	for i, want := range []uuid.UUID{lyon, paris, lisbon} {
		if places[i].ID != want {
			t.Fatalf("place %d = %s %s, want the places by country then oldest first", i, places[i].CountryCode,
				places[i].Name)
		}
	}
}

func TestPlaces(t *testing.T) {
	queries := newQueries(t)
	ctx := context.Background()
	bob := createTestUser(t, queries, "bob@example.com")
	alice := createTestUser(t, queries, "alice@example.com")

	created, err := queries.CreatePlace(ctx, models.CreatePlaceParams{
		UserID:      bob,
		CountryCode: "FR",
		Name:        "Fourvière",
		Category:    "visit",
		MustDo:      true,
		Latitude:    45.7623,
		Longitude:   4.8227,
		Address:     ptr("8 Place de Fourvière, Lyon"),
		City:        ptr("Lyon"),
	})
	if err != nil {
		t.Fatalf("create place: %v", err)
	}
	if created.Address == nil || *created.Address != "8 Place de Fourvière, Lyon" || created.City == nil ||
		*created.City != "Lyon" {
		t.Fatalf("created address %v, town %v; want them saved", created.Address, created.City)
	}
	if created.Visited || !created.MustDo || !near(created.Latitude, 45.7623) || !near(created.Longitude, 4.8227) {
		t.Fatalf("created = %+v, want the place not visited, a must-do, at its position", created)
	}

	places, err := queries.ListPlaces(ctx, models.ListPlacesParams{UserID: bob, CountryCode: "FR"})
	if err != nil || len(places) != 1 || places[0].ID != created.ID {
		t.Fatalf("ListPlaces(bob, FR) = %+v, %v; want the place", places, err)
	}
	others := []models.ListPlacesParams{{UserID: alice, CountryCode: "FR"}, {UserID: bob, CountryCode: "IT"}}
	for _, other := range others {
		if places, err := queries.ListPlaces(ctx, other); err != nil || len(places) != 0 {
			t.Fatalf("ListPlaces(%+v) = %+v, %v; want none: another user's, or another country", other, places, err)
		}
	}

	visited, latitude, longitude := true, 45.76, 4.83
	moved := models.UpdatePlaceParams{
		ID:        created.ID,
		UserID:    alice,
		Visited:   &visited,
		Latitude:  &latitude,
		Longitude: &longitude,
	}
	if _, found, err := queries.UpdateOwnPlace(ctx, moved); err != nil || found {
		t.Fatalf("UpdateOwnPlace() by another user = %v, %v; want not found", found, err)
	}
	moved.UserID = bob
	updated, found, err := queries.UpdateOwnPlace(ctx, moved)
	if err != nil || !found {
		t.Fatalf("UpdateOwnPlace() = %v, %v; want the place updated", found, err)
	}
	if !updated.Visited || updated.Name != "Fourvière" || !updated.MustDo || !near(updated.Latitude, latitude) ||
		!near(updated.Longitude, longitude) || updated.UpdatedAt.Before(created.UpdatedAt) ||
		updated.Address == nil || updated.City == nil {
		t.Fatalf("updated = %+v, want visited and moved, the other fields unchanged", updated)
	}

	// Moved where nothing is known: an empty address and town clear them.
	cleared, found, err := queries.UpdateOwnPlace(ctx, models.UpdatePlaceParams{
		ID: created.ID, UserID: bob, Address: ptr(""), City: ptr(""),
	})
	if err != nil || !found || cleared.Address != nil || cleared.City != nil {
		t.Fatalf("UpdateOwnPlace() clearing the address = %+v, %v, %v; want none", cleared, found, err)
	}

	testPlaceDetails(t, queries, bob, created.ID)
	testPlaceHours(t, queries, bob, alice, created.ID)

	if deleted, err := queries.DeletePlace(ctx, models.DeletePlaceParams{ID: created.ID, UserID: alice}); err != nil ||
		deleted != 0 {
		t.Fatalf("DeletePlace() by another user = %d, %v; want nothing deleted", deleted, err)
	}
	if deleted, err := queries.DeletePlace(ctx, models.DeletePlaceParams{ID: created.ID, UserID: bob}); err != nil ||
		deleted != 1 {
		t.Fatalf("DeletePlace() = %d, %v; want the place deleted", deleted, err)
	}
}

// testPlaceDetails sets the price, website and notes of a place, then clears them.
func testPlaceDetails(t *testing.T, queries *models.Queries, owner, id uuid.UUID) {
	t.Helper()
	ctx := context.Background()
	detailed, found, err := queries.UpdateOwnPlace(ctx, models.UpdatePlaceParams{
		ID: id, UserID: owner, PriceCents: ptr[int64](0), PriceCurrency: ptr("EUR"),
		Website: ptr("https://www.fourviere.org"), Notes: ptr("Go at sunset"),
	})
	if err != nil || !found || detailed.PriceCents == nil || *detailed.PriceCents != 0 ||
		detailed.PriceCurrency == nil || *detailed.PriceCurrency != "EUR" || detailed.Website == nil ||
		detailed.Notes == nil {
		t.Fatalf("UpdateOwnPlace() with details = %+v, %v, %v; want them saved, free kept as 0", detailed, found, err)
	}

	// The amount alone is not sent when clearing: the empty currency clears both.
	cleared, found, err := queries.UpdateOwnPlace(ctx, models.UpdatePlaceParams{
		ID: id, UserID: owner, PriceCurrency: ptr(""), Website: ptr(""),
	})
	if err != nil || !found || cleared.PriceCents != nil || cleared.PriceCurrency != nil || cleared.Website != nil ||
		cleared.Notes == nil {
		t.Fatalf("UpdateOwnPlace() clearing = %+v, %v, %v; want no price nor website, the notes kept", cleared, found,
			err)
	}
}

// testPlaceHours reads a place, sets its hours by hand, then forgets them; someone else finds none of it.
func testPlaceHours(t *testing.T, queries *models.Queries, owner, other, id uuid.UUID) {
	t.Helper()
	ctx := context.Background()
	if _, found, err := queries.GetOwnPlace(ctx, models.GetPlaceParams{ID: id, UserID: other}); err != nil || found {
		t.Fatalf("GetOwnPlace() by someone else = %v, %v; want not found", found, err)
	}
	if place, found, err := queries.GetOwnPlace(ctx, models.GetPlaceParams{ID: id, UserID: owner}); err != nil ||
		!found || place.ID != id {
		t.Fatalf("GetOwnPlace() = %+v, %v, %v; want the place", place, found, err)
	}

	hours := []byte(`{"days":[[{"opens":"09:00","closes":"18:00"}],[],[],[],[],[],[]]}`)
	set := models.SetPlaceHoursParams{
		ID: id, UserID: owner, Hours: hours, HoursStatus: ptr("manual"), TimeZone: ptr("Europe/Paris"),
	}
	if _, found, err := queries.SetOwnPlaceHours(ctx, models.SetPlaceHoursParams{
		ID: id, UserID: other, Hours: hours, HoursStatus: ptr("manual"),
	}); err != nil || found {
		t.Fatalf("SetOwnPlaceHours() by someone else = %v, %v; want not found", found, err)
	}
	saved, found, err := queries.SetOwnPlaceHours(ctx, set)
	if err != nil || !found || len(saved.Hours) == 0 || saved.HoursStatus == nil || *saved.HoursStatus != "manual" ||
		saved.TimeZone == nil || *saved.TimeZone != "Europe/Paris" {
		t.Fatalf("SetOwnPlaceHours() = %+v, %v, %v; want the hours saved with their zone", saved, found, err)
	}

	// Hours without a status that holds them are refused by the database.
	if _, _, err := queries.SetOwnPlaceHours(ctx, models.SetPlaceHoursParams{
		ID: id, UserID: owner, Hours: hours, HoursStatus: ptr("missing"),
	}); err == nil {
		t.Fatal("SetOwnPlaceHours() with hours marked missing = nil error, want the check to refuse it")
	}

	// A lookup leaves hours set by hand alone.
	if _, found, err := queries.SetOwnPlaceHours(ctx, models.SetPlaceHoursParams{
		ID: id, UserID: owner, HoursStatus: ptr("missing"), KeepManual: true,
	}); err != nil || found {
		t.Fatalf("SetOwnPlaceHours() keeping manual hours = %v, %v; want them left alone", found, err)
	}

	forgotten, found, err := queries.SetOwnPlaceHours(ctx, models.SetPlaceHoursParams{ID: id, UserID: owner})
	if err != nil || !found || forgotten.Hours != nil || forgotten.HoursStatus != nil || forgotten.TimeZone == nil {
		t.Fatalf("SetOwnPlaceHours() forgetting = %+v, %v, %v; want no hours, the zone kept", forgotten, found, err)
	}
}

func createTestUser(t *testing.T, queries *models.Queries, email string) uuid.UUID {
	t.Helper()
	user, err := queries.CreateUser(context.Background(), models.CreateUserParams{Email: email, PasswordHash: "hash"})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	return user.ID
}

func near(got, want float64) bool {
	return math.Abs(got-want) < coordinatesTolerance
}
