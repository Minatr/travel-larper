package external

import (
	"context"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

const orsayAnswer = `[{"osm_type":"way","osm_id":63178753,"name":"Musée d'Orsay",
	"namedetails":{"name":"Musée d'Orsay","name:en":"Orsay Museum"},
	"extratags":{"opening_hours":"Tu-Su 09:30-18:00; Th 09:30-21:45","website":"https://www.musee-orsay.fr/"}}]`

func TestNominatimObject(t *testing.T) {
	server, last := serve(t, http.StatusOK, orsayAnswer, nil)

	got, err := NewNominatim(server.URL, testOptions).Object(context.Background(), "way", 63178753)

	want := []OSMObject{{Type: "way", ID: 63178753, Tags: map[string]string{
		"name": "Musée d'Orsay", "name:en": "Orsay Museum", "opening_hours": "Tu-Su 09:30-18:00; Th 09:30-21:45",
		"website": "https://www.musee-orsay.fr/",
	}}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("Object() = %+v, %v; want %+v", got, err, want)
	}
	query := last.URL.Query()
	if last.URL.Path != "/lookup" || query.Get("osm_ids") != "W63178753" || query.Get("extratags") != "1" ||
		query.Get("namedetails") != "1" {
		t.Fatalf("asked %s, want the way looked up with its tags and names", last.URL)
	}
	if last.Header.Get("User-Agent") != testOptions.UserAgent {
		t.Fatalf("agent = %q, want the app's: Nominatim's policy asks for it", last.Header.Get("User-Agent"))
	}
}

func TestNominatimNamed(t *testing.T) {
	server, last := serve(t, http.StatusOK, `[{"osm_type":"node","osm_id":1,"name":"Café Marly","extratags":null}]`,
		nil)

	got, err := NewNominatim(server.URL, testOptions).Named(
		context.Background(), "Café Marly", Position{Latitude: 48.86, Longitude: 2.335}, 50,
	)

	if err != nil || len(got) != 1 || got[0].Tags["name"] != "Café Marly" {
		t.Fatalf("Named() = %+v, %v; want the café, named", got, err)
	}
	query := last.URL.Query()
	if last.URL.Path != "/search" || query.Get("q") != "Café Marly" || query.Get("bounded") != "1" {
		t.Fatalf("asked %s, want a search by name bounded to the box", last.URL)
	}
	box := strings.Split(query.Get("viewbox"), ",")
	if len(box) != 4 || !strings.HasPrefix(box[1], "48.860") || !strings.HasPrefix(box[3], "48.859") {
		t.Fatalf("viewbox = %q, want about 50 m around the point", query.Get("viewbox"))
	}
}

func TestNominatimErrors(t *testing.T) {
	tests := []struct {
		name    string
		status  int
		body    string
		wantErr error
	}{
		{name: "not JSON", status: http.StatusOK, body: "<html>", wantErr: ErrInvalidResponse},
		{name: "down", status: http.StatusBadGateway, wantErr: ErrUnexpectedStatus},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server, _ := serve(t, tt.status, tt.body, nil)

			_, err := NewNominatim(server.URL, testOptions).Object(context.Background(), "node", 1)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Object() error = %v, want %v", err, tt.wantErr)
			}
		})
	}
}

// Only the known kinds of objects are asked, never another text.
func TestNominatimRefusesUnknownObjects(t *testing.T) {
	server, last := serve(t, http.StatusOK, `[]`, nil)
	client := NewNominatim(server.URL, testOptions)

	for _, objectType := range []string{"area", "W", ""} {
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
