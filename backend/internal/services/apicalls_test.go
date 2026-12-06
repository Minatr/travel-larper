package services

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// timeoutError is what the HTTP client returns when its Timeout runs out.
type timeoutError struct{}

func (timeoutError) Error() string   { return "Client.Timeout exceeded" }
func (timeoutError) Timeout() bool   { return true }
func (timeoutError) Temporary() bool { return true }

var _ net.Error = timeoutError{}

func TestNewAPICall(t *testing.T) {
	statusError := func(status int, err error) error { return &external.StatusError{Status: status, Err: err} }
	tests := []struct {
		name        string
		err         error
		wantOutcome APICallOutcome
		wantKind    APICallErrorKind
		wantStatus  int
	}{
		{name: "answered", wantOutcome: APICallOK, wantStatus: http.StatusOK},
		{
			name:        "no such article",
			err:         statusError(http.StatusNotFound, external.ErrNotFound),
			wantOutcome: APICallOK,
			wantStatus:  http.StatusNotFound,
		},
		{
			name:        "rate limited",
			err:         statusError(http.StatusTooManyRequests, &external.RateLimitedError{RetryAfter: time.Minute}),
			wantOutcome: APICallRateLimited,
			wantKind:    APICallTooManyRequests,
			wantStatus:  http.StatusTooManyRequests,
		},
		{
			name:        "server error",
			err:         statusError(http.StatusBadGateway, external.ErrUnexpectedStatus),
			wantOutcome: APICallError,
			wantKind:    APICallHTTP,
			wantStatus:  http.StatusBadGateway,
		},
		{
			name:        "unreadable answer",
			err:         statusError(http.StatusOK, fmt.Errorf("decode: %w", external.ErrInvalidResponse)),
			wantOutcome: APICallError,
			wantKind:    APICallInvalidResponse,
			wantStatus:  http.StatusOK,
		},
		{
			name: "timeout while reading the answer",
			err: statusError(
				http.StatusOK, fmt.Errorf("decode: %w: %w", external.ErrInvalidResponse, timeoutError{}),
			),
			wantOutcome: APICallError,
			wantKind:    APICallTimeout,
			wantStatus:  http.StatusOK,
		},
		{
			name:        "client timeout",
			err:         fmt.Errorf("call fr.wikivoyage.org: %w", timeoutError{}),
			wantOutcome: APICallError,
			wantKind:    APICallTimeout,
		},
		{
			name:        "deadline",
			err:         fmt.Errorf("call: %w", context.DeadlineExceeded),
			wantOutcome: APICallError,
			wantKind:    APICallTimeout,
		},
		{
			name:        "network",
			err:         errors.New("connection refused"),
			wantOutcome: APICallError,
			wantKind:    APICallNetwork,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			bob := uuid.New()

			call := NewAPICall(APIServiceWikivoyage, &bob, tt.err, 120*time.Millisecond)

			if call.Outcome != tt.wantOutcome || call.ErrorKind != tt.wantKind || call.HTTPStatus != tt.wantStatus {
				t.Fatalf("call = %+v, want %s, %q, %d", call, tt.wantOutcome, tt.wantKind, tt.wantStatus)
			}
			if call.Service != APIServiceWikivoyage || *call.UserID != bob || *call.Duration != 120*time.Millisecond {
				t.Fatalf("call = %+v, want Wikivoyage, Bob and 120 ms", call)
			}
		})
	}
}

// fakeAPICallStore keeps the last row, or refuses it with err.
type fakeAPICallStore struct {
	got models.CreateAPICallParams
	err error
}

func (s *fakeAPICallStore) CreateAPICall(_ context.Context, arg models.CreateAPICallParams) error {
	s.got = arg
	return s.err
}

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestAPICallRecorderRecord(t *testing.T) {
	store := &fakeAPICallStore{}
	recorder := NewAPICallRecorder(store, time.Second, discardLogger())

	call := NewAPICall(APIServiceWikivoyage, nil, errors.New("reset"), 1500*time.Millisecond)
	recorder.Record(context.Background(), call)
	recorder.Wait()

	got := store.got
	if got.Service != "wikivoyage" || got.UserID != nil || got.Outcome != "error" ||
		got.ErrorKind == nil || *got.ErrorKind != "network" || got.HttpStatus != nil ||
		got.DurationMs == nil || *got.DurationMs != 1500 {
		t.Fatalf("row = %+v, want a visitor's network error of 1500 ms without status", got)
	}

	recorder.Record(context.Background(), NewAPICacheHit(APIServiceWikivoyage, nil))
	recorder.Wait()
	if store.got.Outcome != "cache_hit" || store.got.ErrorKind != nil || store.got.DurationMs != nil {
		t.Fatalf("row = %+v, want a cache hit without error nor duration", store.got)
	}
}

func TestAPICallRecorderSurvivesAFailingStore(_ *testing.T) {
	store := &fakeAPICallStore{err: errors.New("connection refused")}
	recorder := NewAPICallRecorder(store, time.Second, discardLogger())

	// Logged only: nothing returned, nothing panics.
	recorder.Record(context.Background(), NewAPICacheHit(APIServiceWikivoyage, nil))
	recorder.Wait()
}

// stuckAPICallStore is a database that never answers: it waits for the write to be given up, then says why.
type stuckAPICallStore struct {
	started chan struct{}
	ended   chan error
}

func (s *stuckAPICallStore) CreateAPICall(ctx context.Context, _ models.CreateAPICallParams) error {
	close(s.started)
	<-ctx.Done()
	s.ended <- ctx.Err()
	return ctx.Err()
}

func TestAPICallRecorderNeitherHoldsTheRequestNorWaitsForever(t *testing.T) {
	store := &stuckAPICallStore{started: make(chan struct{}), ended: make(chan error, 1)}
	recorder := NewAPICallRecorder(store, 20*time.Millisecond, discardLogger())

	// Returns while the database is still stuck on the row.
	recorder.Record(context.Background(), NewAPICacheHit(APIServiceWikivoyage, nil))
	<-store.started
	select {
	case <-store.ended:
		t.Fatal("the write ended before Record returned: Record waited for the database")
	default:
	}

	recorder.Wait()
	if err := <-store.ended; !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("write ended with %v, want it given up at the timeout", err)
	}
}

func TestClampToInt32(t *testing.T) {
	if clampToInt32(1<<40) != 1<<31-1 || clampToInt32(-(1<<40)) != -1<<31 || clampToInt32(42) != 42 {
		t.Fatal("clampToInt32 does not keep values within int32")
	}
}
