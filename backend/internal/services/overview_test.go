package services

import (
	"context"
	"errors"
	"testing"
	"time"
)

// fakeOverviewStore answers the overview's questions on the accounts, and keeps the time it was asked from.
type fakeOverviewStore struct {
	pending int64
	oldest  *time.Time
	signups int64
	since   time.Time
}

func (s *fakeOverviewStore) CountPendingAccounts(context.Context) (int64, error) {
	return s.pending, nil
}

func (s *fakeOverviewStore) FindOldestPendingSignup(context.Context) (time.Time, bool, error) {
	if s.oldest == nil {
		return time.Time{}, false, nil
	}
	return *s.oldest, true, nil
}

func (s *fakeOverviewStore) CountSignupsSince(_ context.Context, since time.Time) (int64, error) {
	s.since = since
	return s.signups, nil
}

// fakeUsageReader answers fixed uses, and the same last error for any service.
type fakeUsageReader struct {
	usages    []ServiceUsage
	lastError *LastAPIError
	err       error
}

func (r *fakeUsageReader) List(context.Context, string) ([]ServiceUsage, error) {
	return r.usages, r.err
}

func (r *fakeUsageReader) Detail(_ context.Context, service APIService, _ string) (ServiceUsageDetail, error) {
	return ServiceUsageDetail{ServiceUsage: ServiceUsage{Service: service}, LastError: r.lastError}, nil
}

func TestOverviewService(t *testing.T) {
	now := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	oldest := now.Add(-52 * time.Hour)
	store := &fakeOverviewStore{pending: 3, oldest: &oldest, signups: 2}
	usage := &fakeUsageReader{
		usages: []ServiceUsage{
			{Service: "wikivoyage", Totals: UsageCounts{OK: 10, CacheHit: 80, Failed: 12}},
			{Service: "photon", Totals: UsageCounts{OK: 5, Failed: 9}},
		},
		lastError: &LastAPIError{At: now.Add(-time.Hour), Kind: APICallTimeout},
	}

	service := NewOverviewService(store, usage, 10, func() time.Time { return now })

	overview, err := service.Overview(context.Background())

	if err != nil || overview.PendingAccounts != 3 || overview.OldestPendingSignup == nil ||
		!overview.OldestPendingSignup.Equal(oldest) ||
		overview.Signups != 2 || !store.since.Equal(now.Add(-24*time.Hour)) {
		t.Fatalf("Overview() = %+v, %v, want the oldest pending signup and 2 signups in 24 hours", overview, err)
	}
	// Twelve failures pass the threshold of ten; nine do not.
	if len(overview.FailingServices) != 1 || overview.FailingServices[0].Service != "wikivoyage" ||
		overview.FailingServices[0].Failures != 12 || overview.FailingServices[0].LastError == nil {
		t.Fatalf("failing services = %+v, want Wikivoyage alone, with its last error", overview.FailingServices)
	}
	if overview.Requests != (UsageCounts{OK: 15, CacheHit: 80, Failed: 21}) {
		t.Fatalf("requests = %+v, want the sum of every service", overview.Requests)
	}
}

func TestOverviewServiceWithNothingToDo(t *testing.T) {
	usage := &fakeUsageReader{usages: []ServiceUsage{{Service: "wikivoyage"}}}

	overview, err := NewOverviewService(&fakeOverviewStore{}, usage, 10, time.Now).Overview(context.Background())

	if err != nil || overview.OldestPendingSignup != nil || overview.FailingServices == nil ||
		len(overview.FailingServices) != 0 {
		t.Fatalf("Overview() = %+v, %v, want no pending account and an empty list of failing services", overview, err)
	}
}

func TestOverviewServiceFailsWithTheUsage(t *testing.T) {
	usage := &fakeUsageReader{err: errors.New("database down")}

	service := NewOverviewService(&fakeOverviewStore{}, usage, 10, time.Now)

	if _, err := service.Overview(context.Background()); err == nil {
		t.Fatal("Overview() error = nil, want the usage's error")
	}
}
