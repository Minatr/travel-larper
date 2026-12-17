package external

import (
	"context"
	"errors"
	"net/http"
	"reflect"
	"testing"
)

const photonAnswerBody = `{"type":"FeatureCollection","features":[
	{"type":"Feature","geometry":{"type":"Point","coordinates":[2.3376,48.8606]},
	 "properties":{"name":"Musée du Louvre","street":"Rue de Rivoli","postcode":"75001","city":"Paris",
	  "countrycode":"FR","osm_key":"tourism","osm_value":"museum","osm_type":"W","osm_id":24237451}},
	{"type":"Feature","geometry":{"type":"Point","coordinates":[]},"properties":{"name":"No position"}}
]}`

func TestPhotonSearch(t *testing.T) {
	server, last := serve(t, http.StatusOK, photonAnswerBody, nil)
	client := NewPhoton(server.URL, testOptions)

	places, err := client.Search(context.Background(), "louvre", Position{Latitude: 48.86, Longitude: 2.34}, "fr", 10)
	if err != nil {
		t.Fatalf("Search() error = %v", err)
	}

	want := []PhotonPlace{{
		Position:    Position{Latitude: 48.8606, Longitude: 2.3376},
		Name:        "Musée du Louvre",
		Street:      "Rue de Rivoli",
		Postcode:    "75001",
		City:        "Paris",
		CountryCode: "FR",
		OSMKey:      "tourism",
		OSMValue:    "museum",
		OSMType:     "W",
		OSMID:       24237451,
	}}
	if !reflect.DeepEqual(places, want) {
		t.Fatalf("Search() = %+v, want %+v (a feature without a position left out)", places, want)
	}
	query := last.URL.Query()
	if last.URL.Path != "/api" || query.Get("q") != "louvre" || query.Get("lang") != "fr" ||
		query.Get("limit") != "10" || query.Get("lat") != "48.86" || query.Get("lon") != "2.34" {
		t.Errorf("request = %s, want the search near the point, in French, 10 at most", last.URL)
	}
	if last.Header.Get("User-Agent") != testOptions.UserAgent {
		t.Errorf("User-Agent = %q, want the app's", last.Header.Get("User-Agent"))
	}
}

func TestPhotonReverse(t *testing.T) {
	server, last := serve(t, http.StatusOK, `{"type":"FeatureCollection","features":[]}`, nil)
	client := NewPhoton(server.URL, testOptions)

	filter := ReverseFilter{Limit: 1, Layer: "house", RadiusKm: 0.1}
	places, err := client.Reverse(context.Background(), Position{Latitude: 45.76, Longitude: 4.83}, "en", filter)

	if err != nil || len(places) != 0 {
		t.Fatalf("Reverse() = %v, %v; want no place at sea, without an error", places, err)
	}
	query := last.URL.Query()
	if last.URL.Path != "/reverse" || query.Get("lat") != "45.76" || query.Get("lon") != "4.83" ||
		query.Get("limit") != "1" || query.Get("layer") != "house" || query.Get("radius") != "0.1" {
		t.Errorf("request = %s, want the nearest postal address of the point, within 100 m", last.URL)
	}
}

// Photon's failures keep what they mean and their status, for the cache and the count (services).
func TestPhotonErrors(t *testing.T) {
	server, _ := serve(t, http.StatusTooManyRequests, "", map[string]string{"Retry-After": "60"})
	client := NewPhoton(server.URL, testOptions)

	_, err := client.Search(context.Background(), "louvre", Position{}, "en", 10)

	var rateLimited *RateLimitedError
	if !errors.As(err, &rateLimited) || HTTPStatus(err) != http.StatusTooManyRequests {
		t.Fatalf("Search() error = %v, want a RateLimitedError with its status", err)
	}
}
