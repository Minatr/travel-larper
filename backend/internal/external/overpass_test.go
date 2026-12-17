package external

import (
	"context"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

const louvreAnswer = `{"version":0.6,"elements":[{"type":"way","id":24237451,
	"tags":{"name":"Musée du Louvre","opening_hours":"Mo,Th-Su 09:00-18:00","website":"https://www.louvre.fr"}}]}`

func TestOverpassObject(t *testing.T) {
	server, last := serve(t, http.StatusOK, louvreAnswer, nil)

	got, err := NewOverpass(server.URL, 4, testOptions).Object(context.Background(), "way", 24237451)

	want := []OSMObject{{Type: "way", ID: 24237451, Tags: map[string]string{
		"name": "Musée du Louvre", "opening_hours": "Mo,Th-Su 09:00-18:00", "website": "https://www.louvre.fr",
	}}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("Object() = %+v, %v; want %+v", got, err, want)
	}
	if query := last.URL.Query().Get("data"); query != "[out:json][timeout:4];way(24237451);out tags;" {
		t.Fatalf("query = %q, want the way read with its tags", query)
	}
	if last.Header.Get("User-Agent") != testOptions.UserAgent {
		t.Fatalf("agent = %q, want the app's", last.Header.Get("User-Agent"))
	}
}

func TestOverpassNamedAround(t *testing.T) {
	server, last := serve(t, http.StatusOK, `{"elements":[]}`, nil)

	got, err := NewOverpass(server.URL, 4, testOptions).NamedAround(
		context.Background(), Position{Latitude: 48.8606, Longitude: 2.3376}, 50,
	)

	if err != nil || got == nil || len(got) != 0 {
		t.Fatalf("NamedAround() = %#v, %v; want an empty list", got, err)
	}
	query := last.URL.Query().Get("data")
	for _, want := range []string{
		`nwr(around:50,48.8606,2.3376)["name"]["opening_hours"];`, `nwr(around:50,48.8606,2.3376)["name"]["website"];`,
	} {
		if !strings.Contains(query, want) {
			t.Fatalf("query = %q, want %s", query, want)
		}
	}
}

func TestOverpassErrors(t *testing.T) {
	tests := []struct {
		name    string
		status  int
		body    string
		wantErr error
	}{
		{
			// The server gave up, with a 200 all the same.
			name:    "query timed out",
			status:  http.StatusOK,
			body:    `{"elements":[],"remark":"runtime error: Query timed out after 4 seconds."}`,
			wantErr: ErrInvalidResponse,
		},
		{name: "not JSON", status: http.StatusOK, body: "<html>", wantErr: ErrInvalidResponse},
		{name: "overloaded", status: http.StatusGatewayTimeout, wantErr: ErrUnexpectedStatus},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server, _ := serve(t, tt.status, tt.body, nil)

			_, err := NewOverpass(server.URL, 4, testOptions).Object(context.Background(), "node", 1)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Object() error = %v, want %v", err, tt.wantErr)
			}
		})
	}
}

func TestOverpassRateLimited(t *testing.T) {
	server, _ := serve(t, http.StatusTooManyRequests, "", map[string]string{"Retry-After": "30"})

	_, err := NewOverpass(server.URL, 4, testOptions).Object(context.Background(), "node", 1)

	var limited *RateLimitedError
	if !errors.As(err, &limited) {
		t.Fatalf("Object() error = %v, want a RateLimitedError", err)
	}
}

// Only the known kinds of objects are written into a query, never another text.
func TestOverpassRefusesUnknownObjects(t *testing.T) {
	server, last := serve(t, http.StatusOK, `{"elements":[]}`, nil)
	client := NewOverpass(server.URL, 4, testOptions)

	for _, objectType := range []string{"area", `node(1);out;way`, ""} {
		if _, err := client.Object(context.Background(), objectType, 1); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("Object(%q) error = %v, want ErrInvalidRequest", objectType, err)
		}
	}
	if _, err := client.Object(context.Background(), "node", 0); !errors.Is(err, ErrInvalidRequest) {
		t.Fatalf("Object(node, 0) error = %v, want ErrInvalidRequest", err)
	}
	if last.URL != nil {
		t.Fatalf("called %s, want no call", last.URL)
	}
}
