package models_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// insertCall saves a call made `ago` before until, with the columns the table CHECKs allow.
func insertCall(t *testing.T, pool *pgxpool.Pool, until time.Time, ago time.Duration, outcome string, extra callExtra) {
	t.Helper()
	const insert = `INSERT INTO api_calls (service, outcome, error_kind, http_status, duration_ms, user_id, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`
	service := extra.service
	if service == "" {
		service = "wikivoyage"
	}
	_, err := pool.Exec(context.Background(), insert, service, outcome, extra.kind, extra.status, extra.durationMs,
		extra.userID, until.Add(-ago))
	if err != nil {
		t.Fatalf("insert call: %v", err)
	}
}

// callExtra holds the optional columns of a call.
type callExtra struct {
	service    string
	kind       *string
	status     *int32
	durationMs *int32
	userID     any
}

func TestCountAPICallsBySlice(t *testing.T) {
	pool := newMigratedPool(t)
	queries := models.New(pool)
	until := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	insertCall(t, pool, until, 10*time.Minute, "ok", callExtra{})
	insertCall(t, pool, until, 20*time.Minute, "cache_hit", callExtra{})
	insertCall(t, pool, until, 90*time.Minute, "error", callExtra{})
	insertCall(t, pool, until, 90*time.Minute, "rate_limited", callExtra{service: "photon"})
	// Outside the window: before since, and after until.
	insertCall(t, pool, until, 3*time.Hour, "ok", callExtra{})
	insertCall(t, pool, until, -time.Minute, "ok", callExtra{})

	rows, err := queries.CountAPICallsBySlice(context.Background(), models.CountAPICallsBySliceParams{
		Until: until, SliceSeconds: time.Hour.Seconds(), Since: until.Add(-2 * time.Hour),
	})
	if err != nil {
		t.Fatalf("count api calls by slice: %v", err)
	}

	got := map[string]models.CountAPICallsBySliceRow{}
	for _, row := range rows {
		got[fmt.Sprintf("%s:%d", row.Service, row.Slice)] = row
	}
	newest, older, photon := got["wikivoyage:0"], got["wikivoyage:1"], got["photon:1"]
	if len(rows) != 3 || newest.Ok != 1 || newest.CacheHit != 1 || older.Failed != 1 || photon.RateLimited != 1 {
		t.Fatalf("rows = %+v, want slice 0 with an answer and a cache hit, slice 1 with a failure, photon apart", rows)
	}
}

func TestAPIErrorsAndStats(t *testing.T) {
	pool := newMigratedPool(t)
	queries := models.New(pool)
	ctx := context.Background()
	until := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	since := until.Add(-24 * time.Hour)
	timeout, http, status := "timeout", "http", int32(503)
	for i, ms := range []int32{100, 200, 300, 400, 5000} {
		duration := ms
		outcome, extra := "ok", callExtra{durationMs: &duration}
		if i >= 3 {
			outcome, extra.kind = "error", &timeout
		}
		insertCall(t, pool, until, time.Duration(10+i)*time.Minute, outcome, extra)
	}
	insertCall(t, pool, until, time.Minute, "error", callExtra{kind: &http, status: &status})
	insertCall(t, pool, until, 2*time.Minute, "cache_hit", callExtra{})
	window := models.CountAPIErrorKindsParams{Service: "wikivoyage", Since: since, Until: until}

	kinds, err := queries.CountAPIErrorKinds(ctx, window)
	if err != nil || len(kinds) != 2 || *kinds[0].ErrorKind != "timeout" || kinds[0].Calls != 2 {
		t.Fatalf("error kinds = %+v, %v, want 2 timeouts first, then the HTTP error", kinds, err)
	}

	last, found, err := queries.FindLastAPIError(ctx, models.GetLastAPIErrorParams(window))
	if err != nil || !found || *last.ErrorKind != "http" || *last.HttpStatus != 503 {
		t.Fatalf("last error = %+v, %v, %v, want the HTTP 503 of a minute ago", last, found, err)
	}

	stats, err := queries.GetAPICallStats(ctx, models.GetAPICallStatsParams(window))
	// The cache hit is not timed; all the calls come from visitors here.
	if err != nil || stats.TimedCalls != 5 || stats.MedianMs != 300 || stats.VisitorRequests != 7 {
		t.Fatalf("stats = %+v, %v, want 5 timed calls, a median of 300 ms and 7 visitor requests", stats, err)
	}

	photon := models.GetLastAPIErrorParams{Service: "photon", Since: since, Until: until}
	_, found, err = queries.FindLastAPIError(ctx, photon)
	if err != nil || found {
		t.Fatalf("last photon error found = %v, %v, want none", found, err)
	}
	empty, err := queries.GetAPICallStats(ctx, models.GetAPICallStatsParams(photon))
	if err != nil || empty.TimedCalls != 0 || empty.MedianMs != 0 {
		t.Fatalf("stats without calls = %+v, %v, want zeros", empty, err)
	}
}
