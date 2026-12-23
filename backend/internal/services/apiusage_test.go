package services

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// fakeAPIUsageStore answers with fixed rows and keeps the window it was asked about.
type fakeAPIUsageStore struct {
	slices    []models.CountAPICallsBySliceRow
	kinds     []models.CountAPIErrorKindsRow
	lastError *models.GetLastAPIErrorRow
	stats     models.GetAPICallStatsRow
	asked     models.CountAPICallsBySliceParams
	photos    int64
}

func (s *fakeAPIUsageStore) CountAPICallsBySlice(
	_ context.Context,
	arg models.CountAPICallsBySliceParams,
) ([]models.CountAPICallsBySliceRow, error) {
	s.asked = arg
	return s.slices, nil
}

func (s *fakeAPIUsageStore) CountAPIErrorKinds(
	context.Context,
	models.CountAPIErrorKindsParams,
) ([]models.CountAPIErrorKindsRow, error) {
	return s.kinds, nil
}

func (s *fakeAPIUsageStore) FindLastAPIError(
	context.Context,
	models.GetLastAPIErrorParams,
) (models.GetLastAPIErrorRow, bool, error) {
	if s.lastError == nil {
		return models.GetLastAPIErrorRow{}, false, nil
	}
	return *s.lastError, true, nil
}

func (s *fakeAPIUsageStore) GetAPICallStats(
	context.Context,
	models.GetAPICallStatsParams,
) (models.GetAPICallStatsRow, error) {
	return s.stats, nil
}

func (s *fakeAPIUsageStore) SumPhotoBytes(context.Context) (int64, error) {
	return s.photos, nil
}

var usageNow = time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)

func newUsageService(store *fakeAPIUsageStore) *APIUsageService {
	periods := map[string]UsagePeriod{UsageLastDay: {Slices: 3, SliceLength: time.Hour}}
	return NewAPIUsageService(store, periods, func() time.Time { return usageNow })
}

func TestAPIUsageServiceList(t *testing.T) {
	store := &fakeAPIUsageStore{slices: []models.CountAPICallsBySliceRow{
		{Service: "wikivoyage", Slice: 0, Ok: 2, CacheHit: 5},
		{Service: "wikivoyage", Slice: 2, Failed: 1},
		// A service no longer called is left out.
		{Service: "retired", Slice: 0, Ok: 9},
	}, photos: 52_000}

	usages, err := newUsageService(store).List(context.Background(), UsageLastDay)

	if err != nil || len(usages) != 5 || usages[0].Service != APIServiceWikivoyage ||
		usages[1].Service != APIServicePhoton || usages[2].Service != APIServiceGoogleMaps ||
		usages[3].Service != APIServiceNominatim || usages[4].Service != APIServiceR2 {
		t.Fatalf("List() = %+v, %v, want Wikivoyage, Photon, Google Maps, Nominatim then R2", usages, err)
	}
	// Only R2 keeps files: the space of the photos.
	if usages[4].StorageBytes == nil || *usages[4].StorageBytes != 52_000 || usages[0].StorageBytes != nil ||
		usages[4].StorageLimitBytes == nil || *usages[4].StorageLimitBytes != config.PhotoStorageLimitBytes {
		t.Fatalf("storage = %v for R2, %v for Wikivoyage, want 52000 then none", usages[4].StorageBytes,
			usages[0].StorageBytes)
	}
	// Photon, never called over the period, is listed all the same.
	if usages[1].Totals != (UsageCounts{}) || len(usages[1].Slices) != 3 {
		t.Fatalf("Photon = %+v, want three empty slices", usages[1])
	}
	// The oldest slice first, an empty one counting zero.
	want := []UsageCounts{{Failed: 1}, {}, {OK: 2, CacheHit: 5}}
	for i, counts := range usages[0].Slices {
		if counts != want[i] {
			t.Fatalf("slices = %+v, want %+v", usages[0].Slices, want)
		}
	}
	if usages[0].Totals != (UsageCounts{OK: 2, CacheHit: 5, Failed: 1}) {
		t.Fatalf("totals = %+v, want the sum of the slices", usages[0].Totals)
	}
	if !store.asked.Until.Equal(usageNow) || !store.asked.Since.Equal(usageNow.Add(-3*time.Hour)) ||
		store.asked.SliceSeconds != 3600 {
		t.Fatalf("window asked = %+v, want 3 slices of an hour up to now", store.asked)
	}
}

func TestAPIUsageServiceDetail(t *testing.T) {
	timeout, http, status := "timeout", "http", int32(503)
	store := &fakeAPIUsageStore{
		kinds:     []models.CountAPIErrorKindsRow{{ErrorKind: &timeout, Calls: 3}, {ErrorKind: &http, Calls: 1}},
		lastError: &models.GetLastAPIErrorRow{CreatedAt: usageNow, ErrorKind: &http, HttpStatus: &status},
		stats:     models.GetAPICallStatsRow{TimedCalls: 12, MedianMs: 210, SlowMs: 640, VisitorRequests: 4},
	}

	detail, err := newUsageService(store).Detail(context.Background(), APIServiceWikivoyage, UsageLastDay)

	timeouts := ErrorKindCount{Kind: APICallTimeout, Calls: 3}
	if err != nil || len(detail.ErrorKinds) != 2 || detail.ErrorKinds[0] != timeouts {
		t.Fatalf("Detail() = %+v, %v, want 3 timeouts first", detail, err)
	}
	if detail.LastError == nil || detail.LastError.Kind != APICallHTTP || detail.LastError.HTTPStatus != 503 {
		t.Fatalf("last error = %+v, want the HTTP 503", detail.LastError)
	}
	if *detail.MedianMs != 210 || *detail.SlowMs != 640 || detail.VisitorRequests != 4 || len(detail.Slices) != 3 {
		t.Fatalf("detail = %+v, want 210 and 640 ms, 4 visitor requests and 3 slices", detail)
	}
}

func TestAPIUsageServiceDetailWithoutRealCalls(t *testing.T) {
	store := &fakeAPIUsageStore{stats: models.GetAPICallStatsRow{VisitorRequests: 2}}

	detail, err := newUsageService(store).Detail(context.Background(), APIServiceWikivoyage, UsageLastDay)

	// Only cache hits, or nothing: no response time to show, and no failure.
	if err != nil || detail.MedianMs != nil || detail.SlowMs != nil || detail.LastError != nil ||
		len(detail.ErrorKinds) != 0 {
		t.Fatalf("Detail() = %+v, %v, want no times, no failure", detail, err)
	}
}

func TestAPIUsageServiceRefusals(t *testing.T) {
	service := newUsageService(&fakeAPIUsageStore{})

	if _, err := service.List(context.Background(), "7d"); !errors.Is(err, ErrUnknownUsagePeriod) {
		t.Fatalf("List(7d) error = %v, want ErrUnknownUsagePeriod", err)
	}
	_, err := service.Detail(context.Background(), "no-such-service", UsageLastDay)
	if !errors.Is(err, ErrUnknownAPIService) {
		t.Fatalf("Detail(no-such-service) error = %v, want ErrUnknownAPIService", err)
	}
	_, err = service.Detail(context.Background(), APIServiceWikivoyage, "7d")
	if !errors.Is(err, ErrUnknownUsagePeriod) {
		t.Fatalf("Detail(7d) error = %v, want ErrUnknownUsagePeriod", err)
	}
}
