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
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// fakePlaceHoursFinder answers place or info, or err, and keeps what it was asked.
type fakePlaceHoursFinder struct {
	place     services.Place
	info      services.OSMInfo
	err       error
	gotUserID uuid.UUID
	gotID     uuid.UUID
	gotTarget services.OSMTarget
}

func (f *fakePlaceHoursFinder) Lookup(_ context.Context, userID, id uuid.UUID) (services.Place, error) {
	f.gotUserID, f.gotID = userID, id
	return f.place, f.err
}

func (f *fakePlaceHoursFinder) Info(
	_ context.Context,
	userID uuid.UUID,
	target services.OSMTarget,
) (services.OSMInfo, error) {
	f.gotUserID, f.gotTarget = userID, target
	return f.info, f.err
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
	finder := &fakePlaceHoursFinder{place: testPlace}

	recorder := sendPlaceHoursLookup(finder)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	var got api.Place
	if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil {
		t.Fatalf("decode answer: %v", err)
	}
	if got.Id != testPlace.ID {
		t.Fatalf("answer = %+v, want the place", got)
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

func sendPlaceOsmInfo(finder *fakePlaceHoursFinder, query string) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewPlaceHoursController(finder, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Get("/places/osm-info", func(w http.ResponseWriter, r *http.Request) {
		var params api.GetPlaceOsmInfoParams
		values := r.URL.Query()
		if ref := values.Get("osmRef"); ref != "" {
			params.OsmRef = &ref
		}
		if name := values.Get("name"); name != "" {
			params.Name = &name
		}
		controller.GetPlaceOsmInfo(w, r, params)
	})
	request := httptest.NewRequest(http.MethodGet, "/places/osm-info?"+query, nil)
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestPlaceHoursControllerOsmInfo(t *testing.T) {
	tests := []struct {
		name string
		info services.OSMInfo
		want api.OsmInfo
	}{
		{
			name: "known",
			info: services.OSMInfo{
				Website:        "https://www.musee-orsay.fr",
				Phone:          "+33 1 40 49 48 14",
				PaymentMethods: []string{"card", "cash"},
			},
			want: api.OsmInfo{
				Website: new("https://www.musee-orsay.fr"), Phone: new("+33 1 40 49 48 14"),
				PaymentMethods: []api.PaymentMethod{api.PaymentMethodCard, api.PaymentMethodCash},
			},
		},
		{
			name: "free",
			info: services.OSMInfo{Free: true},
			want: api.OsmInfo{Free: new(true), PaymentMethods: []api.PaymentMethod{}},
		},
		{name: "none known", want: api.OsmInfo{PaymentMethods: []api.PaymentMethod{}}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			finder := &fakePlaceHoursFinder{info: tt.info}

			recorder := sendPlaceOsmInfo(finder, "osmRef=way%2F63178753")

			var got api.OsmInfo
			if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil || recorder.Code != http.StatusOK {
				t.Fatalf("answer = %d %+v, %v; want 200", recorder.Code, got, err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("answer = %+v, want %+v", got, tt.want)
			}
			if finder.gotUserID != testSessionUser.ID || finder.gotTarget.OSMRef != "way/63178753" {
				t.Fatalf("service asked %+v for %v, want the reference, for the session user", finder.gotTarget,
					finder.gotUserID)
			}
		})
	}
}

func TestPlaceHoursControllerOsmInfoErrors(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{"neither a reference nor a name", services.ErrInvalidPlace, http.StatusBadRequest, api.ErrorCodeInvalidPlace},
		{"day's lookups used up", services.ErrDailyLimit, http.StatusTooManyRequests, api.ErrorCodeDailyLimit},
		{
			"Overpass not answering",
			services.ErrSearchUnavailable,
			http.StatusServiceUnavailable,
			api.ErrorCodeSearchUnavailable,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := sendPlaceOsmInfo(&fakePlaceHoursFinder{err: tt.err}, "name=Orsay")

			var got api.Error
			if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil || recorder.Code != tt.wantStatus ||
				got.Code != tt.wantCode {
				t.Fatalf("answer = %d %+v, %v; want %d %s", recorder.Code, got, err, tt.wantStatus, tt.wantCode)
			}
		})
	}
}
