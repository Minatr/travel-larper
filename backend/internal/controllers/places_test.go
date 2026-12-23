package controllers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

var testPlace = services.Place{
	ID:        uuid.New(),
	Country:   "FR",
	Name:      "Fourvière",
	Category:  "visit",
	Latitude:  45.7623,
	Longitude: 4.8227,
	CreatedAt: time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC),
	UpdatedAt: time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC),
}

// fakePlaceKeeper records what it is asked and answers places, or err.
type fakePlaceKeeper struct {
	places     []services.Place
	err        error
	gotUserID  uuid.UUID
	gotCountry string
	listedAll  bool
	gotID      uuid.UUID
	gotNew     services.NewPlace
	gotChanges services.PlaceChanges
	gotDays    [][]services.TimeRange
}

func (k *fakePlaceKeeper) List(_ context.Context, userID uuid.UUID, country string) ([]services.Place, error) {
	k.gotUserID, k.gotCountry = userID, country
	return k.places, k.err
}

func (k *fakePlaceKeeper) ListAll(_ context.Context, userID uuid.UUID) ([]services.Place, error) {
	k.gotUserID, k.gotCountry, k.listedAll = userID, "", true
	return k.places, k.err
}

func (k *fakePlaceKeeper) Create(
	_ context.Context,
	userID uuid.UUID,
	place services.NewPlace,
) (services.Place, error) {
	k.gotUserID, k.gotNew = userID, place
	return testPlace, k.err
}

func (k *fakePlaceKeeper) Update(
	_ context.Context,
	userID, id uuid.UUID,
	changes services.PlaceChanges,
) (services.Place, error) {
	k.gotUserID, k.gotID, k.gotChanges = userID, id, changes
	return testPlace, k.err
}

func (k *fakePlaceKeeper) Delete(_ context.Context, userID, id uuid.UUID) error {
	k.gotUserID, k.gotID = userID, id
	return k.err
}

func (k *fakePlaceKeeper) SetHours(
	_ context.Context,
	userID, id uuid.UUID,
	days [][]services.TimeRange,
) (services.Place, error) {
	k.gotUserID, k.gotID, k.gotDays = userID, id, days
	return testPlace, k.err
}

func (k *fakePlaceKeeper) DeleteHours(_ context.Context, userID, id uuid.UUID) (services.Place, error) {
	k.gotUserID, k.gotID = userID, id
	return testPlace, k.err
}

// sendPlace calls the place routes through RequireSession, as the router does.
func sendPlace(keeper *fakePlaceKeeper, method, path, body string) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewPlaceController(keeper, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Get("/places", func(w http.ResponseWriter, r *http.Request) {
		var params api.ListPlacesParams
		if r.URL.Query().Has("country") {
			country := r.URL.Query().Get("country")
			params.Country = &country
		}
		controller.ListPlaces(w, r, params)
	})
	protected.Post("/places", controller.CreatePlace)
	protected.Patch("/places/{id}", func(w http.ResponseWriter, r *http.Request) {
		controller.UpdatePlace(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	protected.Delete("/places/{id}", func(w http.ResponseWriter, r *http.Request) {
		controller.DeletePlace(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	protected.Put("/places/{id}/hours", func(w http.ResponseWriter, r *http.Request) {
		controller.SetPlaceHours(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	protected.Delete("/places/{id}/hours", func(w http.ResponseWriter, r *http.Request) {
		controller.DeletePlaceHours(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestPlaceControllerList(t *testing.T) {
	keeper := &fakePlaceKeeper{places: []services.Place{testPlace}}

	recorder := sendPlace(keeper, http.MethodGet, "/places?country=FR", "")

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	var got []api.Place
	if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil {
		t.Fatalf("decode answer: %v", err)
	}
	if len(got) != 1 || got[0].Id != testPlace.ID || got[0].Name != "Fourvière" {
		t.Fatalf("answer = %+v, want the place", got)
	}
	if keeper.gotUserID != testSessionUser.ID || keeper.gotCountry != "FR" {
		t.Fatalf("service asked for %v in %q, want the session user's places in FR", keeper.gotUserID,
			keeper.gotCountry)
	}
}

func TestPlaceControllerListsTheWholeLibraryWithoutACountry(t *testing.T) {
	keeper := &fakePlaceKeeper{places: []services.Place{testPlace}}

	recorder := sendPlace(keeper, http.MethodGet, "/places", "")

	if recorder.Code != http.StatusOK || !keeper.listedAll || keeper.gotUserID != testSessionUser.ID {
		t.Fatalf("status = %d, whole library = %v for %v, want the session user's whole library", recorder.Code,
			keeper.listedAll, keeper.gotUserID)
	}
}

func TestPlaceControllerListWithoutPlaces(t *testing.T) {
	recorder := sendPlace(&fakePlaceKeeper{}, http.MethodGet, "/places?country=FR", "")

	if body := strings.TrimSpace(recorder.Body.String()); recorder.Code != http.StatusOK || body != "[]" {
		t.Fatalf("answer = %d %s, want 200 and an empty list", recorder.Code, body)
	}
}

func TestPlaceControllerCreate(t *testing.T) {
	keeper := &fakePlaceKeeper{}
	body := `{"country":"FR","name":"Fourvière","category":"visit","latitude":45.7623,"longitude":4.8227}`

	recorder := sendPlace(keeper, http.MethodPost, "/places", body)

	if recorder.Code != http.StatusCreated {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusCreated)
	}
	want := services.NewPlace{Country: "FR", Name: "Fourvière", Category: "visit", Latitude: 45.7623, Longitude: 4.8227}
	// mustDo left out: false.
	if keeper.gotUserID != testSessionUser.ID || !reflect.DeepEqual(keeper.gotNew, want) {
		t.Fatalf("service got %v, %+v; want the session user and %+v", keeper.gotUserID, keeper.gotNew, want)
	}
}

func TestPlaceControllerCreateWithDetails(t *testing.T) {
	keeper := &fakePlaceKeeper{}
	body := `{"country":"FR","name":"Louvre","category":"visit","latitude":48.86,"longitude":2.34,
		"priceCents":2200,"priceCurrency":"EUR","website":"https://www.louvre.fr","notes":"Book a slot",
		"osmRef":"way/24237451","phone":"+33 1 40 20 53 17","paymentMethods":["card","cash"]}`

	recorder := sendPlace(keeper, http.MethodPost, "/places", body)

	got := keeper.gotNew
	if recorder.Code != http.StatusCreated || got.PriceCents == nil || *got.PriceCents != 2200 ||
		got.PriceCurrency == nil || *got.PriceCurrency != "EUR" || got.Website != "https://www.louvre.fr" ||
		got.Notes != "Book a slot" || got.OSMRef != "way/24237451" || got.Phone != "+33 1 40 20 53 17" ||
		!slices.Equal(got.PaymentMethods, []string{"card", "cash"}) {
		t.Fatalf("answer %d, service got %+v; want the details passed on", recorder.Code, got)
	}
}

func TestPlaceControllerUpdateDetails(t *testing.T) {
	keeper := &fakePlaceKeeper{}
	path := "/places/" + testPlace.ID.String()

	recorder := sendPlace(keeper, http.MethodPatch, path,
		`{"priceCurrency":"","website":"","notes":"Late","phone":"","paymentMethods":[]}`)

	got := keeper.gotChanges
	if recorder.Code != http.StatusOK || got.PriceCents != nil || got.PriceCurrency == nil ||
		*got.PriceCurrency != "" || got.Website == nil || *got.Website != "" || got.Notes == nil ||
		*got.Notes != "Late" || got.Phone == nil || *got.Phone != "" || got.PaymentMethods == nil ||
		len(*got.PaymentMethods) != 0 {
		t.Fatalf("answer %d, changes %+v; want the price, website, phone and payment cleared, the notes set",
			recorder.Code, got)
	}
}

func TestPlaceControllerUpdate(t *testing.T) {
	keeper := &fakePlaceKeeper{}
	path := "/places/" + testPlace.ID.String()

	recorder := sendPlace(keeper, http.MethodPatch, path, `{"category":"food","visited":true}`)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	got := keeper.gotChanges
	if keeper.gotUserID != testSessionUser.ID || keeper.gotID != testPlace.ID {
		t.Fatalf("service asked for place %v of %v, want the place of the session user", keeper.gotID,
			keeper.gotUserID)
	}
	if got.Category == nil || *got.Category != "food" || got.Visited == nil || !*got.Visited ||
		got.Name != nil || got.MustDo != nil || got.Latitude != nil || got.Longitude != nil {
		t.Fatalf("changes = %+v, want the category and visited only", got)
	}
}

func TestPlaceControllerDelete(t *testing.T) {
	keeper := &fakePlaceKeeper{}

	recorder := sendPlace(keeper, http.MethodDelete, "/places/"+testPlace.ID.String(), "")

	if recorder.Code != http.StatusNoContent || recorder.Body.Len() != 0 {
		t.Fatalf("answer = %d %q, want 204 without a body", recorder.Code, recorder.Body.String())
	}
	if keeper.gotUserID != testSessionUser.ID || keeper.gotID != testPlace.ID {
		t.Fatalf("service asked for place %v of %v, want the place of the session user", keeper.gotID,
			keeper.gotUserID)
	}
}

func TestPlaceControllerSetHours(t *testing.T) {
	keeper := &fakePlaceKeeper{}
	body := `{"days":[[{"opens":"12:00","closes":"14:30"},{"opens":"19:00","closes":"23:00"}],[],[],[],[],[],[]]}`

	recorder := sendPlace(keeper, http.MethodPut, "/places/"+testPlace.ID.String()+"/hours", body)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	if keeper.gotUserID != testSessionUser.ID || keeper.gotID != testPlace.ID {
		t.Fatalf("service asked for place %v of %v, want the place of the session user", keeper.gotID,
			keeper.gotUserID)
	}
	want := []services.TimeRange{{Opens: "12:00", Closes: "14:30"}, {Opens: "19:00", Closes: "23:00"}}
	if len(keeper.gotDays) != 7 || !slices.Equal(keeper.gotDays[0], want) || len(keeper.gotDays[1]) != 0 {
		t.Fatalf("service got %+v, want Monday's two ranges and the other days closed", keeper.gotDays)
	}
}

func TestPlaceControllerDeleteHours(t *testing.T) {
	keeper := &fakePlaceKeeper{}

	recorder := sendPlace(keeper, http.MethodDelete, "/places/"+testPlace.ID.String()+"/hours", "")

	if recorder.Code != http.StatusOK || keeper.gotUserID != testSessionUser.ID || keeper.gotID != testPlace.ID {
		t.Fatalf("answer %d for place %v of %v, want 200 for the place of the session user", recorder.Code,
			keeper.gotID, keeper.gotUserID)
	}
}

func TestPlaceControllerErrors(t *testing.T) {
	placePath := "/places/" + testPlace.ID.String()
	tests := []struct {
		name       string
		method     string
		path       string
		body       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{
			name:       "unknown country",
			method:     http.MethodGet,
			path:       "/places?country=ZZ",
			err:        services.ErrCountryNotFound,
			wantStatus: http.StatusNotFound,
			wantCode:   api.ErrorCodeNotFound,
		},
		{
			name:       "place of another user",
			method:     http.MethodPatch,
			path:       placePath,
			body:       `{"visited":true}`,
			err:        services.ErrPlaceNotFound,
			wantStatus: http.StatusNotFound,
			wantCode:   api.ErrorCodeNotFound,
		},
		{
			name:       "deleting a place of another user",
			method:     http.MethodDelete,
			path:       placePath,
			err:        services.ErrPlaceNotFound,
			wantStatus: http.StatusNotFound,
			wantCode:   api.ErrorCodeNotFound,
		},
		{
			name:       "invalid place",
			method:     http.MethodPost,
			path:       "/places",
			body:       `{"country":"FR","name":" ","category":"visit","latitude":0,"longitude":0}`,
			err:        services.ErrInvalidPlace,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidPlace,
		},
		{
			name:       "place without its position",
			method:     http.MethodPost,
			path:       "/places",
			body:       `{"country":"FR","name":"Fourvière","category":"visit"}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			name:       "place with a null field",
			method:     http.MethodPost,
			path:       "/places",
			body:       `{"country":"FR","name":null,"category":"visit","latitude":45.76,"longitude":4.82}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			name:       "unknown field",
			method:     http.MethodPatch,
			path:       placePath,
			body:       `{"userId":"someone else"}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			name:       "invalid hours",
			method:     http.MethodPut,
			path:       placePath + "/hours",
			body:       `{"days":[]}`,
			err:        services.ErrInvalidPlace,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidPlace,
		},
		{
			name:       "hours of another user's place",
			method:     http.MethodDelete,
			path:       placePath + "/hours",
			err:        services.ErrPlaceNotFound,
			wantStatus: http.StatusNotFound,
			wantCode:   api.ErrorCodeNotFound,
		},
		{
			name:       "unexpected error",
			method:     http.MethodGet,
			path:       "/places?country=FR",
			err:        errors.New("connection reset"),
			wantStatus: http.StatusInternalServerError,
			wantCode:   api.ErrorCodeInternalError,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := sendPlace(&fakePlaceKeeper{err: tt.err}, tt.method, tt.path, tt.body)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			var got api.Error
			if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil || got.Code != tt.wantCode {
				t.Fatalf("error = %+v, %v; want %s", got, err, tt.wantCode)
			}
		})
	}
}
