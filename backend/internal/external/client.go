// Package external calls the free third-party services (Wikivoyage, Photon, Cloudflare R2…). Each client paces its own
// calls and reports a refusal for rate limiting as a RateLimitedError; the services above cache the answers.
package external

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"sync"
	"time"
)

// ErrNotFound is returned when the service knows nothing at that address (HTTP 404, empty result).
var ErrNotFound = errors.New("not found")

// ErrInvalidResponse is returned when the service answers something that cannot be read.
var ErrInvalidResponse = errors.New("invalid response")

// ErrUnexpectedStatus is returned for an HTTP status the client does not expect.
var ErrUnexpectedStatus = errors.New("unexpected status")

// ErrInvalidRequest is returned, without calling the service, for a request the client will not send.
var ErrInvalidRequest = errors.New("invalid request")

// StatusError is an answer of the service that is not the one asked for: its HTTP status, around what it means
// (ErrNotFound, a RateLimitedError, ErrInvalidResponse, ErrUnexpectedStatus).
type StatusError struct {
	Status int
	Err    error
}

func (e *StatusError) Error() string {
	return fmt.Sprintf("HTTP %d: %v", e.Status, e.Err)
}

func (e *StatusError) Unwrap() error {
	return e.Err
}

// HTTPStatus returns the HTTP status that err carries, and 0 when the service never answered (timeout, network).
func HTTPStatus(err error) int {
	var statusError *StatusError
	if errors.As(err, &statusError) {
		return statusError.Status
	}
	return 0
}

// ErrBusy is returned without calling when the next free slot of the service is further than Options.MaxWait: better
// an answer without it now than a page that waits.
var ErrBusy = errors.New("service busy")

// RateLimitedError is returned on HTTP 429: the service asks to wait RetryAfter before calling again.
type RateLimitedError struct {
	RetryAfter time.Duration
}

func (e *RateLimitedError) Error() string {
	return fmt.Sprintf("rate limited, retry after %s", e.RetryAfter)
}

// Options are the settings shared by the clients (internal/config).
type Options struct {
	Timeout          time.Duration
	MinInterval      time.Duration
	MaxWait          time.Duration
	DefaultBackoff   time.Duration
	UserAgent        string
	MaxResponseBytes int64
}

// jsonClient sends paced GET requests and decodes their JSON answer.
type jsonClient struct {
	http    *http.Client
	pacer   *pacer
	options Options
}

func newJSONClient(options Options) *jsonClient {
	return &jsonClient{
		http:    &http.Client{Timeout: options.Timeout},
		pacer:   &pacer{interval: options.MinInterval, maxWait: options.MaxWait, now: time.Now},
		options: options,
	}
}

// get calls url and decodes its JSON answer into target.
func (c *jsonClient) get(ctx context.Context, url string, headers map[string]string, target any) (err error) {
	if err = c.pacer.wait(ctx); err != nil {
		return err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, http.NoBody)
	if err != nil {
		return fmt.Errorf("build request: %w", err)
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", c.options.UserAgent)
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	response, err := c.http.Do(request)
	if err != nil {
		return fmt.Errorf("call %s: %w", request.URL.Host, err)
	}
	defer func() { err = errors.Join(err, closeBody(response.Body, c.options.MaxResponseBytes)) }()

	switch response.StatusCode {
	case http.StatusOK:
		body := io.LimitReader(response.Body, c.options.MaxResponseBytes)
		if err := json.NewDecoder(body).Decode(target); err != nil {
			return &StatusError{
				Status: response.StatusCode,
				Err:    fmt.Errorf("decode %s answer: %w: %w", request.URL.Host, ErrInvalidResponse, err),
			}
		}
		return nil
	case http.StatusNotFound:
		return &StatusError{Status: response.StatusCode, Err: ErrNotFound}
	case http.StatusTooManyRequests:
		retry := retryAfter(response.Header.Get("Retry-After"), c.options.DefaultBackoff)
		return &StatusError{Status: response.StatusCode, Err: &RateLimitedError{RetryAfter: retry}}
	default:
		unexpected := fmt.Errorf("call %s: %w", request.URL.Host, ErrUnexpectedStatus)
		return &StatusError{Status: response.StatusCode, Err: unexpected}
	}
}

// closeBody drains what is left of the body, so that the connection can be reused, then closes it.
func closeBody(body io.ReadCloser, maxBytes int64) error {
	if _, err := io.Copy(io.Discard, io.LimitReader(body, maxBytes)); err != nil {
		return errors.Join(fmt.Errorf("drain body: %w", err), body.Close())
	}
	if err := body.Close(); err != nil {
		return fmt.Errorf("close body: %w", err)
	}
	return nil
}

// retryAfter reads a Retry-After header: seconds, or an HTTP date.
func retryAfter(header string, fallback time.Duration) time.Duration {
	if seconds, err := strconv.Atoi(header); err == nil && seconds > 0 {
		return time.Duration(seconds) * time.Second
	}
	if date, err := http.ParseTime(header); err == nil {
		if wait := time.Until(date); wait > 0 {
			return wait
		}
	}
	return fallback
}

// pacer spaces the calls to a service by at least interval: a caller waits its turn, unless it comes later than
// maxWait. A caller who gives up while waiting frees its slot when nobody came after it.
type pacer struct {
	mu       sync.Mutex
	interval time.Duration
	maxWait  time.Duration
	next     time.Time
	now      func() time.Time
}

func (p *pacer) wait(ctx context.Context) error {
	p.mu.Lock()
	now := p.now()
	start := p.next
	if start.Before(now) {
		start = now
	}
	delay := start.Sub(now)
	if delay > p.maxWait {
		p.mu.Unlock()
		return ErrBusy
	}
	p.next = start.Add(p.interval)
	p.mu.Unlock()

	if delay <= 0 {
		return nil
	}
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil
	case <-ctx.Done():
		p.release(start)
		return fmt.Errorf("wait for the service: %w", ctx.Err())
	}
}

// release gives back the slot starting at start, if it is still the last one taken.
func (p *pacer) release(start time.Time) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.next.Equal(start.Add(p.interval)) {
		p.next = start
	}
}
