package external

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"
)

// GoogleMaps reads where a Google Maps short link (maps.app.goo.gl/…) leads: the long link holds the place's name and
// position. No API: one request whose redirect is read, never followed.
type GoogleMaps struct {
	http    *http.Client
	pacer   *pacer
	options Options
}

// NewGoogleMaps creates a GoogleMaps client.
func NewGoogleMaps(options Options) *GoogleMaps {
	return &GoogleMaps{
		http: &http.Client{
			Timeout: options.Timeout,
			// The redirect is the answer: following it would load Google Maps' page (or its consent page in Europe).
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
		pacer:   &pacer{interval: options.MinInterval, maxWait: options.MaxWait, now: time.Now},
		options: options,
	}
}

// Resolve returns the address shortLink redirects to, absolute. ErrNotFound when it leads nowhere (an expired link).
// The caller checks shortLink is Google's: this client calls whatever it is given.
func (g *GoogleMaps) Resolve(ctx context.Context, shortLink string) (target string, err error) {
	if err = g.pacer.wait(ctx); err != nil {
		return "", err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, shortLink, http.NoBody)
	if err != nil {
		return "", fmt.Errorf("build request: %w", err)
	}
	request.Header.Set("User-Agent", g.options.UserAgent)
	response, err := g.http.Do(request)
	if err != nil {
		return "", fmt.Errorf("google maps: call %s: %w", request.URL.Host, err)
	}
	defer func() { err = errors.Join(err, closeBody(response.Body, g.options.MaxResponseBytes)) }()

	switch {
	case response.StatusCode >= http.StatusMultipleChoices && response.StatusCode < http.StatusBadRequest:
		location, err := response.Location()
		if err != nil {
			return "", &StatusError{
				Status: response.StatusCode,
				Err:    fmt.Errorf("google maps: redirect without a location: %w", ErrInvalidResponse),
			}
		}
		return location.String(), nil
	case response.StatusCode == http.StatusOK || response.StatusCode == http.StatusNotFound:
		// A page instead of a redirect: the link leads to no place.
		return "", &StatusError{Status: response.StatusCode, Err: ErrNotFound}
	case response.StatusCode == http.StatusTooManyRequests:
		retry := retryAfter(response.Header.Get("Retry-After"), g.options.DefaultBackoff)
		return "", &StatusError{Status: response.StatusCode, Err: &RateLimitedError{RetryAfter: retry}}
	default:
		unexpected := fmt.Errorf("google maps: call %s: %w", request.URL.Host, ErrUnexpectedStatus)
		return "", &StatusError{Status: response.StatusCode, Err: unexpected}
	}
}
