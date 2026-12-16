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
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// fakePlaceLinkFinder answers place, or err, and keeps what it was asked.
type fakePlaceLinkFinder struct {
	place       services.LinkedPlace
	err         error
	gotUserID   uuid.UUID
	gotText     string
	gotLanguage string
}

func (f *fakePlaceLinkFinder) Find(_ context.Context, userID uuid.UUID, text, language string) (
	services.LinkedPlace,
	error,
) {
	f.gotUserID, f.gotText, f.gotLanguage = userID, text, language
	return f.place, f.err
}

func sendPlaceLink(finder *fakePlaceLinkFinder) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewPlaceLinkController(finder, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Get("/places/google-link", func(w http.ResponseWriter, r *http.Request) {
		controller.GetGoogleMapsPlace(w, r, api.GetGoogleMapsPlaceParams{
			Url: "https://maps.app.goo.gl/AbC123", Lang: api.GetGoogleMapsPlaceParamsLangFr,
		})
	})
	request := httptest.NewRequest(http.MethodGet, "/places/google-link", nil)
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestPlaceLinkControllerFind(t *testing.T) {
	finder := &fakePlaceLinkFinder{place: services.LinkedPlace{
		Name: "Musée du Louvre", Latitude: 48.8606, Longitude: 2.3376, Category: "visit",
	}}

	recorder := sendPlaceLink(finder)

	if finder.gotUserID != testSessionUser.ID || finder.gotText != "https://maps.app.goo.gl/AbC123" ||
		finder.gotLanguage != "fr" {
		t.Fatalf("finder asked %+v, want the session user's link, in French", finder)
	}
	var body api.LinkedPlace
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	if recorder.Code != http.StatusOK || body.Name == nil || *body.Name != "Musée du Louvre" ||
		body.Category == nil || *body.Category != api.PlaceCategoryVisit || body.Address != nil || body.Country != nil {
		t.Fatalf("status %d, body %+v; want the place, without what is unknown", recorder.Code, body)
	}
}

func TestPlaceLinkControllerErrors(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{"not a Google Maps link", services.ErrInvalidLink, http.StatusBadRequest, api.ErrorCodeInvalidParameter},
		{"no precise place", services.ErrNotAPlace, http.StatusUnprocessableEntity, api.ErrorCodeNotAPlace},
		{"daily limit", services.ErrDailyLimit, http.StatusTooManyRequests, api.ErrorCodeDailyLimit},
		{
			"Google down",
			errors.Join(services.ErrSearchUnavailable, errors.New("connection reset")),
			http.StatusServiceUnavailable,
			api.ErrorCodeSearchUnavailable,
		},
		{"unexpected", errors.New("connection reset"), http.StatusInternalServerError, api.ErrorCodeInternalError},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := sendPlaceLink(&fakePlaceLinkFinder{err: tt.err})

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
