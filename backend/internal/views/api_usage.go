package views

import (
	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// NewAPIUsageList builds the use of every external service over the period.
func NewAPIUsageList(period string, usages []services.ServiceUsage) api.ApiUsageList {
	list := api.ApiUsageList{Period: api.ApiUsagePeriod(period), Services: make([]api.ApiServiceUsage, len(usages))}
	for i, usage := range usages {
		list.Services[i] = newAPIServiceUsage(usage)
	}
	return list
}

// NewAPIServiceUsageDetail builds the use of one external service over the period, with its failures, response
// times and visitors.
func NewAPIServiceUsageDetail(period string, detail services.ServiceUsageDetail) api.ApiServiceUsageDetail {
	usage := newAPIServiceUsage(detail.ServiceUsage)
	response := api.ApiServiceUsageDetail{
		Period:            api.ApiUsagePeriod(period),
		Service:           usage.Service,
		Totals:            usage.Totals,
		Slices:            usage.Slices,
		ErrorKinds:        make([]api.ApiErrorKindCount, len(detail.ErrorKinds)),
		VisitorRequests:   detail.VisitorRequests,
		StorageBytes:      usage.StorageBytes,
		StorageLimitBytes: usage.StorageLimitBytes,
	}
	for i, kind := range detail.ErrorKinds {
		response.ErrorKinds[i] = api.ApiErrorKindCount{Kind: api.ApiErrorKind(kind.Kind), Calls: kind.Calls}
	}
	response.LastError = newAPILastError(detail.LastError)
	response.MedianMs, response.SlowMs = detail.MedianMs, detail.SlowMs
	return response
}

// newAPILastError builds the last failure of a service, nil without any; its status only when the service answered.
func newAPILastError(last *services.LastAPIError) *api.ApiLastError {
	if last == nil {
		return nil
	}
	response := &api.ApiLastError{At: last.At.UTC(), Kind: api.ApiErrorKind(last.Kind)}
	if last.HTTPStatus != 0 {
		status := last.HTTPStatus
		response.HttpStatus = &status
	}
	return response
}

func newAPIServiceUsage(usage services.ServiceUsage) api.ApiServiceUsage {
	slices := make([]api.ApiCallCounts, len(usage.Slices))
	for i, counts := range usage.Slices {
		slices[i] = newAPICallCounts(counts)
	}
	return api.ApiServiceUsage{
		Service:           string(usage.Service),
		Totals:            newAPICallCounts(usage.Totals),
		Slices:            slices,
		StorageBytes:      usage.StorageBytes,
		StorageLimitBytes: usage.StorageLimitBytes,
	}
}

func newAPICallCounts(counts services.UsageCounts) api.ApiCallCounts {
	return api.ApiCallCounts{
		Ok:          counts.OK,
		CacheHit:    counts.CacheHit,
		Failed:      counts.Failed,
		RateLimited: counts.RateLimited,
	}
}
