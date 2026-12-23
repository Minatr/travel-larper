package services

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// APIService names an external service in the api_calls table: a fixed list, one entry per service the app calls.
type APIService string

// External services, as named in api_calls.
const (
	// APIServiceWikivoyage is the summary of a country's Wikivoyage article.
	APIServiceWikivoyage APIService = "wikivoyage"
	// APIServicePhoton is the search for new places, and the address under a pin.
	APIServicePhoton APIService = "photon"
	// APIServiceGoogleMaps is where a Google Maps short link leads: a redirect read, no API.
	APIServiceGoogleMaps APIService = "google_maps"
	// APIServiceNominatim reads the opening hours and practical details of a place in OpenStreetMap.
	APIServiceNominatim APIService = "nominatim"
	// APIServiceR2 keeps the files of the profile photos (Cloudflare R2): uploads, reads and deletions.
	APIServiceR2 APIService = "r2"
)

// APIServices lists every service the app calls, in the order the admin panel shows them: a service gets its place
// there as soon as it is counted, even before its first call.
func APIServices() []APIService {
	return []APIService{APIServiceWikivoyage, APIServicePhoton, APIServiceGoogleMaps, APIServiceNominatim, APIServiceR2}
}

// APICallOutcome is how a request to an external service ended: answered, served by the cache instead, failed, or
// refused for calling too often. "No such article" is an answer: ok.
type APICallOutcome string

// API call outcomes, as checked by the api_calls table.
const (
	APICallOK          APICallOutcome = "ok"
	APICallCacheHit    APICallOutcome = "cache_hit"
	APICallError       APICallOutcome = "error"
	APICallRateLimited APICallOutcome = "rate_limited"
)

// APICallErrorKind sorts the failures, so that they can be counted ("12 timeouts on Tuesday night"); the details stay
// in the server's logs.
type APICallErrorKind string

// API call error kinds, as checked by the api_calls table.
const (
	APICallTimeout         APICallErrorKind = "timeout"
	APICallNetwork         APICallErrorKind = "network"
	APICallHTTP            APICallErrorKind = "http"
	APICallInvalidResponse APICallErrorKind = "invalid_response"
	APICallTooManyRequests APICallErrorKind = "rate_limited"
)

// APICall is one row of api_calls. UserID is nil for a visitor; ErrorKind is empty without an error; HTTPStatus is 0
// when the service never answered; Duration is nil for a cache hit.
type APICall struct {
	Service    APIService
	UserID     *uuid.UUID
	Outcome    APICallOutcome
	ErrorKind  APICallErrorKind
	HTTPStatus int
	Duration   *time.Duration
}

// NewAPICall describes a call to service that took duration and ended with err (nil when answered).
func NewAPICall(service APIService, userID *uuid.UUID, err error, duration time.Duration) APICall {
	call := APICall{Service: service, UserID: userID, Outcome: APICallOK, Duration: &duration}
	if status := external.HTTPStatus(err); status != 0 {
		call.HTTPStatus = status
	} else if err == nil || errors.Is(err, external.ErrNotFound) {
		call.HTTPStatus = http.StatusOK
	}
	var rateLimited *external.RateLimitedError
	var netError net.Error
	switch {
	case err == nil, errors.Is(err, external.ErrNotFound):
	case errors.As(err, &rateLimited):
		call.Outcome, call.ErrorKind = APICallRateLimited, APICallTooManyRequests
	// Before the unreadable answer and the status: a body cut by the timeout carries both, and it is a timeout.
	case errors.Is(err, context.DeadlineExceeded), errors.As(err, &netError) && netError.Timeout():
		call.Outcome, call.ErrorKind = APICallError, APICallTimeout
	case errors.Is(err, external.ErrInvalidResponse):
		call.Outcome, call.ErrorKind = APICallError, APICallInvalidResponse
	case call.HTTPStatus != 0:
		call.Outcome, call.ErrorKind = APICallError, APICallHTTP
	default:
		call.Outcome, call.ErrorKind = APICallError, APICallNetwork
	}
	return call
}

// NewAPICacheHit describes an answer of service that its cache gave instead of calling it.
func NewAPICacheHit(service APIService, userID *uuid.UUID) APICall {
	return APICall{Service: service, UserID: userID, Outcome: APICallCacheHit}
}

// APICallStore saves the calls to the external services.
type APICallStore interface {
	CreateAPICall(ctx context.Context, arg models.CreateAPICallParams) error
}

// APICallRecorder keeps a trace of every call to an external service, and of every answer its cache gave instead.
type APICallRecorder struct {
	store   APICallStore
	timeout time.Duration
	logger  *slog.Logger
	writes  sync.WaitGroup
}

// NewAPICallRecorder creates an APICallRecorder whose writes give up after timeout.
func NewAPICallRecorder(store APICallStore, timeout time.Duration, logger *slog.Logger) *APICallRecorder {
	return &APICallRecorder{store: store, timeout: timeout, logger: logger}
}

// Record saves call in the background and returns at once: a slow database must not hold the user's answer. A failure
// or a write past the timeout is logged, never returned; the row is then lost, the request is not.
func (r *APICallRecorder) Record(ctx context.Context, call APICall) {
	params := models.CreateAPICallParams{
		Service: string(call.Service),
		UserID:  call.UserID,
		Outcome: string(call.Outcome),
	}
	if call.ErrorKind != "" {
		kind := string(call.ErrorKind)
		params.ErrorKind = &kind
	}
	if call.HTTPStatus != 0 {
		status := clampToInt32(int64(call.HTTPStatus))
		params.HttpStatus = &status
	}
	if call.Duration != nil {
		milliseconds := clampToInt32(call.Duration.Milliseconds())
		params.DurationMs = &milliseconds
	}
	// Saved even if the visitor left meanwhile: the call happened.
	writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), r.timeout)
	r.writes.Go(func() {
		defer cancel()
		if err := r.store.CreateAPICall(writeCtx, params); err != nil {
			r.logger.Error("record api call", "service", call.Service, "outcome", call.Outcome, "error", err)
		}
	})
}

// Wait blocks until the writes started by Record have ended, each within its timeout: at shutdown, so that no row is
// lost, and in tests.
func (r *APICallRecorder) Wait() {
	r.writes.Wait()
}

// clampToInt32 fits value into the table's integer columns. An HTTP status and a call bounded by its timeout always
// fit; the bounds only rule out an overflow.
func clampToInt32(value int64) int32 {
	return int32(max(math.MinInt32, min(math.MaxInt32, value)))
}
