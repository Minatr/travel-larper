package services

import (
	"context"
	"fmt"
	"time"
)

// OverviewStore reads what the overview tells of the accounts.
type OverviewStore interface {
	CountPendingAccounts(ctx context.Context) (int64, error)
	FindOldestPendingSignup(ctx context.Context) (time.Time, bool, error)
	CountSignupsSince(ctx context.Context, since time.Time) (int64, error)
}

// UsageReader tells how the external services were used (APIUsageService).
type UsageReader interface {
	List(ctx context.Context, periodName string) ([]ServiceUsage, error)
	Detail(ctx context.Context, service APIService, periodName string) (ServiceUsageDetail, error)
}

// FailingService is a service with many failures in the last 24 hours, and its last one.
type FailingService struct {
	Service   APIService
	Failures  int64
	LastError *LastAPIError
}

// Overview is what needs an admin and the last 24 hours at a glance. OldestPendingSignup is nil when no account waits
// for approval; Requests adds up the requests to every service.
type Overview struct {
	PendingAccounts     int64
	OldestPendingSignup *time.Time
	FailingServices     []FailingService
	Signups             int64
	Requests            UsageCounts
}

// OverviewService gathers the overview of the admin panel.
type OverviewService struct {
	store            OverviewStore
	usage            UsageReader
	failureThreshold int64
	now              func() time.Time
}

// NewOverviewService creates an OverviewService; a service with failureThreshold failures or more in 24 hours is
// failing.
func NewOverviewService(
	store OverviewStore,
	usage UsageReader,
	failureThreshold int64,
	now func() time.Time,
) *OverviewService {
	return &OverviewService{store: store, usage: usage, failureThreshold: failureThreshold, now: now}
}

// Overview returns the overview, the last 24 hours counted back from now like the API usage.
func (s *OverviewService) Overview(ctx context.Context) (Overview, error) {
	var overview Overview
	pending, err := s.store.CountPendingAccounts(ctx)
	if err != nil {
		return Overview{}, fmt.Errorf("count pending accounts: %w", err)
	}
	overview.PendingAccounts = pending
	oldest, found, err := s.store.FindOldestPendingSignup(ctx)
	if err != nil {
		return Overview{}, err
	}
	if found {
		overview.OldestPendingSignup = &oldest
	}
	if overview.Signups, err = s.store.CountSignupsSince(ctx, s.now().Add(-24*time.Hour)); err != nil {
		return Overview{}, fmt.Errorf("count signups: %w", err)
	}
	usages, err := s.usage.List(ctx, UsageLastDay)
	if err != nil {
		return Overview{}, err
	}
	overview.FailingServices = []FailingService{}
	for _, usage := range usages {
		overview.Requests = overview.Requests.plus(usage.Totals)
		if usage.Totals.Failed < s.failureThreshold {
			continue
		}
		detail, err := s.usage.Detail(ctx, usage.Service, UsageLastDay)
		if err != nil {
			return Overview{}, err
		}
		overview.FailingServices = append(overview.FailingServices, FailingService{
			Service: usage.Service, Failures: usage.Totals.Failed, LastError: detail.LastError,
		})
	}
	return overview, nil
}
