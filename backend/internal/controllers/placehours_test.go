package controllers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// fakePlaceHoursFinder answers lookup, or err, and keeps what it was asked.
type fakePlaceHoursFinder struct {
	lookup    services.HoursLookup
	err       error
	gotUserID uuid.UUID
	gotID     uuid.UUID
}

func (f *fakePlaceHoursFinder) Lookup(_ context.Context, userID, id uuid.UUID) (services.HoursLookup, error) {
	f.gotUserID, f.gotID = userID, id
	return f.lookup, f.err
}

func sendPlaceHoursLookup(finder *fakePlaceHoursFinder) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewPlaceHoursController(finder, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Post("/places/{id}/hours/lookup", func(w http.ResponseWriter, r *http.Request) {
		controller.LookupPlaceHours(w, r, uuid.MustParse(chi.URLParam(r, "id")))
	})
	request := httptest.NewRequest(http.MethodPost, "/places/"+testPlace.ID.String()+"/hours/lookup", nil)
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestPlaceHoursControllerLookup(t *testing.T) {
	finder := &fakePlaceHoursFinder{lookup: services.HoursLookup{Place: testPlace, Website: "https://www.louvre.fr"}}

	recorder := sendPlaceHoursLookup(finder)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	var got api.HoursLookup
	if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil {
		t.Fatalf("decode answer: %v", err)
	}
	if got.Place.Id != testPlace.ID || got.Website == nil || *got.Website != "https://www.louvre.fr" {
		t.Fatalf("answer = %+v, want the place and the website offered", got)
	}
	if finder.gotUserID != testSessionUser.ID || finder.gotID != testPlace.ID {
		t.Fatalf("service asked for place %v of %v, want the place of the session user", finder.gotID,
			finder.gotUserID)
	}
}

func TestPlaceHoursControllerErrors(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{"place of another user", services.ErrPlaceNotFound, http.StatusNotFound, api.ErrorCodeNotFound},
		{"hours set by hand", services.ErrManualHours, http.StatusConflict, api.ErrorCodeManualHours},
		{"day's lookups used up", services.ErrDailyLimit, http.StatusTooManyRequests, api.ErrorCodeDailyLimit},
		{
			"Overpass not answering",
			services.ErrSearchUnavailable,
			http.StatusServiceUnavailable,
			api.ErrorCodeSearchUnavailable,
		},
		{"unexpected error", errors.New("boom"), http.StatusInternalServerError, api.ErrorCodeInternalError},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := sendPlaceHoursLookup(&fakePlaceHoursFinder{err: tt.err})

			var got api.Error
			if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil || recorder.Code != tt.wantStatus ||
				got.Code != tt.wantCode {
				t.Fatalf("answer = %d %+v, %v; want %d %s", recorder.Code, got, err, tt.wantStatus, tt.wantCode)
			}
		})
	}
}
