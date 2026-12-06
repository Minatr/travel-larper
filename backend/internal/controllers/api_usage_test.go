package controllers

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// fakeAPIUsage answers with a fixed use, or err, and keeps what it was asked.
type fakeAPIUsage struct {
	err        error
	gotPeriod  string
	gotService services.APIService
}

var testUsage = services.ServiceUsage{
	Service: services.APIServiceWikivoyage,
	Totals:  services.UsageCounts{OK: 3, CacheHit: 9},
	Slices:  []services.UsageCounts{{OK: 1}, {OK: 2, CacheHit: 9}},
}

func (f *fakeAPIUsage) List(_ context.Context, periodName string) ([]services.ServiceUsage, error) {
	f.gotPeriod = periodName
	return []services.ServiceUsage{testUsage}, f.err
}

func (f *fakeAPIUsage) Detail(
	_ context.Context,
	service services.APIService,
	periodName string,
) (services.ServiceUsageDetail, error) {
	f.gotService, f.gotPeriod = service, periodName
	return services.ServiceUsageDetail{
		ServiceUsage: testUsage,
		ErrorKinds:   []services.ErrorKindCount{{Kind: services.APICallTimeout, Calls: 2}},
		LastError: &services.LastAPIError{
			At:   time.Date(2026, 12, 6, 11, 0, 0, 0, time.UTC),
			Kind: services.APICallTimeout,
		},
	}, f.err
}

// sendAPIUsage serves one request, the period read from the query as the generated code does.
func sendAPIUsage(usage *fakeAPIUsage, target string) *httptest.ResponseRecorder {
	controller := NewAPIUsageController(usage, slog.New(slog.NewTextHandler(io.Discard, nil)))
	period := func(r *http.Request) *api.ApiUsagePeriod {
		if value := r.URL.Query().Get("period"); value != "" {
			typed := api.ApiUsagePeriod(value)
			return &typed
		}
		return nil
	}
	router := chi.NewRouter()
	router.Get("/admin/api-usage", func(w http.ResponseWriter, r *http.Request) {
		controller.ListAPIUsage(w, r, api.ListAPIUsageParams{Period: period(r)})
	})
	router.Get("/admin/api-usage/{service}", func(w http.ResponseWriter, r *http.Request) {
		params := api.GetAPIServiceUsageParams{Period: period(r)}
		controller.GetAPIServiceUsage(w, r, chi.URLParam(r, "service"), params)
	})
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, target, nil))
	return recorder
}

func TestAPIUsageControllerList(t *testing.T) {
	usage := &fakeAPIUsage{}

	recorder := sendAPIUsage(usage, "/admin/api-usage")

	if recorder.Code != http.StatusOK || usage.gotPeriod != services.UsageLastDay {
		t.Fatalf("status %d, period %q, want 200 and the last 24 hours by default", recorder.Code, usage.gotPeriod)
	}
	var body api.ApiUsageList
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	if body.Period != "24h" || len(body.Services) != 1 || body.Services[0].Slices[1].CacheHit != 9 ||
		body.Services[0].Totals.Ok != 3 {
		t.Fatalf("body = %+v, want Wikivoyage with its slices and totals", body)
	}
}

func TestAPIUsageControllerDetail(t *testing.T) {
	usage := &fakeAPIUsage{}

	recorder := sendAPIUsage(usage, "/admin/api-usage/wikivoyage?period=30d")

	if recorder.Code != http.StatusOK || usage.gotService != "wikivoyage" || usage.gotPeriod != "30d" {
		t.Fatalf("status %d, asked %q over %q, want 200, wikivoyage, 30d", recorder.Code, usage.gotService,
			usage.gotPeriod)
	}
	var body map[string]any
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	lastError, _ := body["lastError"].(map[string]any)
	// Without any real call, no response time at all rather than a misleading 0.
	_, hasMedian := body["medianMs"]
	if lastError["kind"] != "timeout" || lastError["httpStatus"] != nil || hasMedian {
		t.Fatalf("body = %v, want the last timeout without status, and no response time", body)
	}
}

func TestAPIUsageControllerErrors(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		target     string
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{
			name:       "unknown period",
			target:     "/admin/api-usage?period=7d",
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidParameter,
		},
		{
			name:       "unknown service",
			err:        services.ErrUnknownAPIService,
			target:     "/admin/api-usage/photon",
			wantStatus: http.StatusNotFound,
			wantCode:   api.ErrorCodeNotFound,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := sendAPIUsage(&fakeAPIUsage{err: tt.err}, tt.target)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			assertErrorBody(t, recorder, tt.wantCode)
		})
	}
}
