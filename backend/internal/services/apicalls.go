package services

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"net"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// APIService names an external service in the api_calls table: a fixed list, one entry per service the app calls.
type APIService string

// APIServiceWikivoyage is the summary of a country's Wikivoyage article.
const APIServiceWikivoyage APIService = "wikivoyage"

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
	case errors.Is(err, external.ErrInvalidResponse):
		call.Outcome, call.ErrorKind = APICallError, APICallInvalidResponse
	case call.HTTPStatus != 0:
		call.Outcome, call.ErrorKind = APICallError, APICallHTTP
	case errors.Is(err, context.DeadlineExceeded), errors.As(err, &netError) && netError.Timeout():
		call.Outcome, call.ErrorKind = APICallError, APICallTimeout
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
	store  APICallStore
	logger *slog.Logger
}

// NewAPICallRecorder creates an APICallRecorder.
func NewAPICallRecorder(store APICallStore, logger *slog.Logger) *APICallRecorder {
	return &APICallRecorder{store: store, logger: logger}
}

// Record saves call. A failure is logged, never returned: counting must not break the user's request.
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
	if err := r.store.CreateAPICall(context.WithoutCancel(ctx), params); err != nil {
		r.logger.Error("record api call", "service", call.Service, "outcome", call.Outcome, "error", err)
	}
}

// clampToInt32 fits value into the table's integer columns. An HTTP status and a call bounded by its timeout always
// fit; the bounds only rule out an overflow.
func clampToInt32(value int64) int32 {
	return int32(max(math.MinInt32, min(math.MaxInt32, value)))
}
