package external

import (
	"context"
	"errors"
	"net/http"
	"testing"
)

func TestGoogleMapsResolve(t *testing.T) {
	const target = "https://www.google.com/maps/place/Louvre/@48.86,2.33,17z"
	tests := []struct {
		name    string
		status  int
		headers map[string]string
		want    string
		wantErr error
	}{
		{name: "redirected", status: http.StatusFound, headers: map[string]string{"Location": target}, want: target},
		{name: "a page, no redirect", status: http.StatusOK, wantErr: ErrNotFound},
		{name: "expired", status: http.StatusNotFound, wantErr: ErrNotFound},
		{name: "redirect without location", status: http.StatusFound, wantErr: ErrInvalidResponse},
		{name: "server error", status: http.StatusInternalServerError, wantErr: ErrUnexpectedStatus},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server, last := serve(t, tt.status, "", tt.headers)
			client := NewGoogleMaps(testOptions)

			got, err := client.Resolve(context.Background(), server.URL+"/AbC123")

			if !errors.Is(err, tt.wantErr) || got != tt.want {
				t.Fatalf("Resolve() = %q, %v; want %q, %v", got, err, tt.want, tt.wantErr)
			}
			if last.URL.Path != "/AbC123" || last.Header.Get("User-Agent") != testOptions.UserAgent {
				t.Fatalf("asked %s with agent %q", last.URL.Path, last.Header.Get("User-Agent"))
			}
		})
	}
}

func TestGoogleMapsResolveRateLimited(t *testing.T) {
	server, _ := serve(t, http.StatusTooManyRequests, "", map[string]string{"Retry-After": "30"})

	_, err := NewGoogleMaps(testOptions).Resolve(context.Background(), server.URL)

	var limited *RateLimitedError
	if !errors.As(err, &limited) || HTTPStatus(err) != http.StatusTooManyRequests {
		t.Fatalf("Resolve() error = %v, want a RateLimitedError", err)
	}
}
