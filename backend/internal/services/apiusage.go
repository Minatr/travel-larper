package services

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// Names of the usage periods, as the API spells them.
const (
	UsageLastDay   = "24h"
	UsageLastMonth = "30d"
)

// UsagePeriod is a window of time counted back from now, cut in slices of equal length: the last 24 hours in slices of
// an hour, say. A sliding window: it depends on no time zone, and the counters of the services do not matter.
type UsagePeriod struct {
	Slices      int
	SliceLength time.Duration
}

// UsageCounts is how many requests to a service ended each way.
type UsageCounts struct {
	OK, CacheHit, Failed, RateLimited int64
}

func (c UsageCounts) plus(other UsageCounts) UsageCounts {
	return UsageCounts{
		OK:          c.OK + other.OK,
		CacheHit:    c.CacheHit + other.CacheHit,
		Failed:      c.Failed + other.Failed,
		RateLimited: c.RateLimited + other.RateLimited,
	}
}

// ServiceUsage is the use of a service over a period: its totals, and its slices from the oldest to the newest.
// StorageBytes is the space the files kept in it take, for a service that keeps files (R2), nil for the others, and
// StorageLimitBytes the space allowed to them.
type ServiceUsage struct {
	Service           APIService
	Totals            UsageCounts
	Slices            []UsageCounts
	StorageBytes      *int64
	StorageLimitBytes *int64
}

// ErrorKindCount is how many failures of a kind a service had.
type ErrorKindCount struct {
	Kind  APICallErrorKind
	Calls int64
}

// LastAPIError is the last failure of a service. HTTPStatus is 0 when the service never answered.
type LastAPIError struct {
	At         time.Time
	Kind       APICallErrorKind
	HTTPStatus int32
}

// ServiceUsageDetail adds to the use of a service its failures by kind, its last failure (nil without any), its
// response times in milliseconds (nil without any real call: the cache hits are not timed) and the requests of
// visitors. SlowMs is the time one real call in 20 exceeds.
type ServiceUsageDetail struct {
	ServiceUsage
	ErrorKinds      []ErrorKindCount
	LastError       *LastAPIError
	MedianMs        *int32
	SlowMs          *int32
	VisitorRequests int64
}

// APIUsageStore reads the counted calls to the external services.
type APIUsageStore interface {
	CountAPICallsBySlice(
		ctx context.Context,
		arg models.CountAPICallsBySliceParams,
	) ([]models.CountAPICallsBySliceRow, error)
	CountAPIErrorKinds(ctx context.Context, arg models.CountAPIErrorKindsParams) ([]models.CountAPIErrorKindsRow, error)
	FindLastAPIError(ctx context.Context, arg models.GetLastAPIErrorParams) (models.GetLastAPIErrorRow, bool, error)
	GetAPICallStats(ctx context.Context, arg models.GetAPICallStatsParams) (models.GetAPICallStatsRow, error)
	SumPhotoBytes(ctx context.Context) (int64, error)
}

// APIUsageService tells the admins how the external services were used, from the calls APICallRecorder counted.
type APIUsageService struct {
	store   APIUsageStore
	periods map[string]UsagePeriod
	now     func() time.Time
}

// NewAPIUsageService creates an APIUsageService offering the periods by name ("24h"…); now gives the current time.
func NewAPIUsageService(store APIUsageStore, periods map[string]UsagePeriod, now func() time.Time) *APIUsageService {
	return &APIUsageService{store: store, periods: periods, now: now}
}

// window is a period placed in time: since excluded, until included.
type window struct {
	period       UsagePeriod
	since, until time.Time
}

func (s *APIUsageService) window(periodName string) (window, error) {
	period, ok := s.periods[periodName]
	if !ok {
		return window{}, ErrUnknownUsagePeriod
	}
	until := s.now()
	since := until.Add(-time.Duration(period.Slices) * period.SliceLength)
	return window{period: period, since: since, until: until}, nil
}

// List returns the use of every service over the period, in the order of APIServices.
func (s *APIUsageService) List(ctx context.Context, periodName string) ([]ServiceUsage, error) {
	window, err := s.window(periodName)
	if err != nil {
		return nil, err
	}
	bySlice, err := s.slices(ctx, window)
	if err != nil {
		return nil, err
	}
	services := APIServices()
	usages := make([]ServiceUsage, len(services))
	for i, service := range services {
		usages[i] = usageOf(service, bySlice[service], window.period.Slices)
		if err := s.addStorage(ctx, &usages[i]); err != nil {
			return nil, err
		}
	}
	return usages, nil
}

// Detail returns the use of one service over the period, with its failures, response times and visitors.
func (s *APIUsageService) Detail(
	ctx context.Context,
	service APIService,
	periodName string,
) (ServiceUsageDetail, error) {
	if !slices.Contains(APIServices(), service) {
		return ServiceUsageDetail{}, ErrUnknownAPIService
	}
	window, err := s.window(periodName)
	if err != nil {
		return ServiceUsageDetail{}, err
	}
	bySlice, err := s.slices(ctx, window)
	if err != nil {
		return ServiceUsageDetail{}, err
	}
	detail := ServiceUsageDetail{ServiceUsage: usageOf(service, bySlice[service], window.period.Slices)}
	if err := s.addStorage(ctx, &detail.ServiceUsage); err != nil {
		return ServiceUsageDetail{}, err
	}
	if detail.ErrorKinds, err = s.errorKinds(ctx, service, window); err != nil {
		return ServiceUsageDetail{}, err
	}
	if detail.LastError, err = s.lastError(ctx, service, window); err != nil {
		return ServiceUsageDetail{}, err
	}
	stats, err := s.store.GetAPICallStats(ctx, models.GetAPICallStatsParams{
		Service: string(service), Since: window.since, Until: window.until,
	})
	if err != nil {
		return ServiceUsageDetail{}, fmt.Errorf("get api call stats: %w", err)
	}
	if stats.TimedCalls > 0 {
		detail.MedianMs, detail.SlowMs = &stats.MedianMs, &stats.SlowMs
	}
	detail.VisitorRequests = stats.VisitorRequests
	return detail, nil
}

// addStorage adds to the usage of R2 the space the profile photos take, and the space allowed to them; the other
// services keep nothing.
func (s *APIUsageService) addStorage(ctx context.Context, usage *ServiceUsage) error {
	if usage.Service != APIServiceR2 {
		return nil
	}
	used, err := s.store.SumPhotoBytes(ctx)
	if err != nil {
		return fmt.Errorf("sum photo bytes: %w", err)
	}
	limit := config.PhotoStorageLimitBytes
	usage.StorageBytes, usage.StorageLimitBytes = &used, &limit
	return nil
}

// slices returns the counts of each service, by slice number (0 for the newest).
func (s *APIUsageService) slices(ctx context.Context, window window) (map[APIService]map[int]UsageCounts, error) {
	rows, err := s.store.CountAPICallsBySlice(ctx, models.CountAPICallsBySliceParams{
		Until:        window.until,
		SliceSeconds: window.period.SliceLength.Seconds(),
		Since:        window.since,
	})
	if err != nil {
		return nil, fmt.Errorf("count api calls by slice: %w", err)
	}
	bySlice := map[APIService]map[int]UsageCounts{}
	for _, row := range rows {
		service := APIService(row.Service)
		if bySlice[service] == nil {
			bySlice[service] = map[int]UsageCounts{}
		}
		bySlice[service][int(row.Slice)] = UsageCounts{
			OK: row.Ok, CacheHit: row.CacheHit, Failed: row.Failed, RateLimited: row.RateLimited,
		}
	}
	return bySlice, nil
}

// usageOf lays out the slices of a service from the oldest to the newest, an empty slice counting zero.
func usageOf(service APIService, bySlice map[int]UsageCounts, sliceCount int) ServiceUsage {
	usage := ServiceUsage{Service: service, Slices: make([]UsageCounts, sliceCount)}
	for i := range sliceCount {
		// The oldest slice has the highest number.
		counts := bySlice[sliceCount-1-i]
		usage.Slices[i] = counts
		usage.Totals = usage.Totals.plus(counts)
	}
	return usage
}

func (s *APIUsageService) errorKinds(ctx context.Context, service APIService, window window) ([]ErrorKindCount, error) {
	rows, err := s.store.CountAPIErrorKinds(ctx, models.CountAPIErrorKindsParams{
		Service: string(service), Since: window.since, Until: window.until,
	})
	if err != nil {
		return nil, fmt.Errorf("count api error kinds: %w", err)
	}
	kinds := make([]ErrorKindCount, 0, len(rows))
	for _, row := range rows {
		if row.ErrorKind != nil {
			kinds = append(kinds, ErrorKindCount{Kind: APICallErrorKind(*row.ErrorKind), Calls: row.Calls})
		}
	}
	return kinds, nil
}

func (s *APIUsageService) lastError(ctx context.Context, service APIService, window window) (*LastAPIError, error) {
	row, found, err := s.store.FindLastAPIError(ctx, models.GetLastAPIErrorParams{
		Service: string(service), Since: window.since, Until: window.until,
	})
	if err != nil || !found {
		return nil, err
	}
	last := LastAPIError{At: row.CreatedAt}
	if row.ErrorKind != nil {
		last.Kind = APICallErrorKind(*row.ErrorKind)
	}
	if row.HttpStatus != nil {
		last.HTTPStatus = *row.HttpStatus
	}
	return &last, nil
}
