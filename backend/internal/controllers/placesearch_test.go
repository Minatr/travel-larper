package controllers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// fakePlaceFinder answers places and label, or err, and keeps what it was asked.
type fakePlaceFinder struct {
	places      []services.FoundPlace
	address     services.FoundAddress
	err         error
	gotUserID   uuid.UUID
	gotQuery    string
	gotPosition external.Position
	gotLanguage string
}

func (f *fakePlaceFinder) Search(
	_ context.Context, userID uuid.UUID, query string, near external.Position, language string,
) ([]services.FoundPlace, error) {
	f.gotUserID, f.gotQuery, f.gotPosition, f.gotLanguage = userID, query, near, language
	return f.places, f.err
}

func (f *fakePlaceFinder) Address(
	_ context.Context, userID uuid.UUID, at external.Position, language string,
) (services.FoundAddress, error) {
	f.gotUserID, f.gotPosition, f.gotLanguage = userID, at, language
	return f.address, f.err
}

func sendPlaceSearch(finder *fakePlaceFinder, path string) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewPlaceSearchController(finder, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Get("/places/search", func(w http.ResponseWriter, r *http.Request) {
		controller.SearchPlaces(w, r, api.SearchPlacesParams{
			Q: r.URL.Query().Get("q"), Lat: 48.86, Lon: 2.34, Lang: api.SearchPlacesParamsLangFr,
		})
	})
	protected.Get("/places/address", func(w http.ResponseWriter, r *http.Request) {
		params := api.GetPlaceAddressParams{Lat: 45.76, Lon: 4.83, Lang: api.GetPlaceAddressParamsLangFr}
		controller.GetPlaceAddress(w, r, params)
	})
	request := httptest.NewRequest(http.MethodGet, path, nil)
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestPlaceSearchControllerSearch(t *testing.T) {
	finder := &fakePlaceFinder{places: []services.FoundPlace{
		{Name: "Musée du Louvre", Address: "Rue de Rivoli, Paris", Country: "FR", Category: "visit"},
		{Name: "Louvre Lens", Country: "FR"},
	}}

	recorder := sendPlaceSearch(finder, "/places/search?q=louvre")

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	if finder.gotUserID != testSessionUser.ID || finder.gotQuery != "louvre" || finder.gotLanguage != "fr" ||
		finder.gotPosition != (external.Position{Latitude: 48.86, Longitude: 2.34}) {
		t.Fatalf("finder asked %+v, want the session user's search near the point, in French", finder)
	}
	var body []api.FoundPlace
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	guessed := len(body) == 2 && body[0].Category != nil && *body[0].Category == api.PlaceCategoryVisit
	if !guessed || body[1].Address != nil || body[1].Category != nil {
		t.Fatalf("body = %+v, want the places, without an empty address or category", body)
	}
}

func TestPlaceSearchControllerAddress(t *testing.T) {
	finder := &fakePlaceFinder{address: services.FoundAddress{Label: "Rue Mercière, Lyon", City: "Lyon"}}

	recorder := sendPlaceSearch(finder, "/places/address")

	var body api.PlaceAddress
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	if recorder.Code != http.StatusOK || body.Label == nil || *body.Label != "Rue Mercière, Lyon" ||
		body.City == nil || *body.City != "Lyon" {
		t.Fatalf("status %d, body %+v; want the label and the town", recorder.Code, body)
	}

	// At sea: neither.
	recorder = sendPlaceSearch(&fakePlaceFinder{}, "/places/address")
	if body := recorder.Body.String(); recorder.Code != http.StatusOK || strings.TrimSpace(body) != "{}" {
		t.Fatalf("at sea: status %d, body %s; want an empty address", recorder.Code, body)
	}
}

func TestPlaceSearchControllerErrors(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{"invalid", services.ErrInvalidSearch, http.StatusBadRequest, api.ErrorCodeInvalidParameter},
		{"daily limit", services.ErrSearchDailyLimit, http.StatusTooManyRequests, api.ErrorCodeDailyLimit},
		{
			"Photon down",
			errors.Join(services.ErrSearchUnavailable, errors.New("connection reset")),
			http.StatusServiceUnavailable,
			api.ErrorCodeSearchUnavailable,
		},
		{"unexpected", errors.New("connection reset"), http.StatusInternalServerError, api.ErrorCodeInternalError},
	}
	for _, tt := range tests {
		for _, path := range []string{"/places/search?q=louvre", "/places/address"} {
			t.Run(tt.name+" "+path, func(t *testing.T) {
				recorder := sendPlaceSearch(&fakePlaceFinder{err: tt.err}, path)

				if recorder.Code != tt.wantStatus {
					t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
				}
				var body api.Error
				if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
					t.Fatalf("decode body: %v", err)
				}
				if body.Code != tt.wantCode || strings.Contains(body.Message, "connection reset") {
					t.Fatalf("error = %+v, want %q without the internal detail", body, tt.wantCode)
				}
			})
		}
	}
}
