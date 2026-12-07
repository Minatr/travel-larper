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
	"time"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

type fakeOverview struct {
	overview services.Overview
	err      error
}

func (f fakeOverview) Overview(context.Context) (services.Overview, error) {
	return f.overview, f.err
}

func sendOverview(reader fakeOverview) *httptest.ResponseRecorder {
	controller := NewOverviewController(reader, slog.New(slog.NewTextHandler(io.Discard, nil)))
	recorder := httptest.NewRecorder()
	controller.GetAdminOverview(recorder, httptest.NewRequest(http.MethodGet, "/admin/overview", nil))
	return recorder
}

func TestOverviewController(t *testing.T) {
	oldest := time.Date(2026, 12, 4, 8, 0, 0, 0, time.UTC)
	recorder := sendOverview(fakeOverview{overview: services.Overview{
		PendingAccounts:     3,
		OldestPendingSignup: &oldest,
		FailingServices:     []services.FailingService{{Service: "wikivoyage", Failures: 12}},
		Signups:             2,
		Requests:            services.UsageCounts{OK: 3, CacheHit: 30},
	}})

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", recorder.Code)
	}
	var body api.AdminOverview
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	if body.PendingAccounts != 3 || body.OldestPendingSignupAt == nil || !body.OldestPendingSignupAt.Equal(oldest) ||
		len(body.FailingServices) != 1 || body.FailingServices[0].LastError != nil ||
		body.LastDay.Signups != 2 || body.LastDay.Requests.CacheHit != 30 {
		t.Fatalf("body = %+v, want the overview as given", body)
	}
}

func TestOverviewControllerWithoutPendingAccount(t *testing.T) {
	recorder := sendOverview(fakeOverview{overview: services.Overview{FailingServices: []services.FailingService{}}})

	var body map[string]any
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode body: %v", err)
	}
	// No date rather than a zero one; an empty list rather than null.
	if _, present := body["oldestPendingSignupAt"]; present || body["failingServices"] == nil {
		t.Fatalf("body = %v, want no oldest signup and an empty list of failing services", body)
	}
}

func TestOverviewControllerHidesInternalErrors(t *testing.T) {
	recorder := sendOverview(fakeOverview{err: errors.New("connection refused")})

	if recorder.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", recorder.Code)
	}
	assertErrorBody(t, recorder, api.ErrorCodeInternalError)
}
