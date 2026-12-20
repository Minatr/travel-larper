package external

import (
	"context"
	"fmt"
	"math"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// NominatimURL is the OpenStreetMap Foundation's public Nominatim server: free and without a key. Its policy allows
// lookups triggered by a user, one a second at most, with a User-Agent naming the app and the answers cached.
const NominatimURL = "https://nominatim.openstreetmap.org"

// metersPerDegree is the length of a degree of latitude, about the same everywhere.
const metersPerDegree = 111_320

// osmTypeLetters are the letters Nominatim names the kinds of OpenStreetMap objects by, in a lookup.
var osmTypeLetters = map[string]string{"node": "N", "way": "W", "relation": "R"}

// OSMObject is an object of OpenStreetMap with its tags (name and its translations, opening_hours, website…).
type OSMObject struct {
	Type string
	ID   int64
	Tags map[string]string
}

// Nominatim reads objects of OpenStreetMap with their tags.
type Nominatim struct {
	client  *jsonClient
	baseURL string
}

// NewNominatim creates a Nominatim client; baseURL is NominatimURL outside tests.
func NewNominatim(baseURL string, options Options) *Nominatim {
	return &Nominatim{client: newJSONClient(options), baseURL: baseURL}
}

type nominatimPlace struct {
	OSMType     string            `json:"osm_type"`
	OSMID       int64             `json:"osm_id"`
	Name        string            `json:"name"`
	ExtraTags   map[string]string `json:"extratags"`
	NameDetails map[string]string `json:"namedetails"`
}

// Object returns the object objectType ("node", "way" or "relation") numbered id: none when it no longer exists.
func (n *Nominatim) Object(ctx context.Context, objectType string, id int64) ([]OSMObject, error) {
	letter, ok := osmTypeLetters[objectType]
	if !ok || id <= 0 {
		return nil, fmt.Errorf("nominatim: object %s/%d: %w", objectType, id, ErrInvalidRequest)
	}
	values := url.Values{}
	values.Set("osm_ids", letter+strconv.FormatInt(id, 10))
	return n.ask(ctx, "/lookup", values)
}

// Named returns the objects named like `name` within about radiusMeters of `at`: a square around it, Nominatim
// searching no circle.
func (n *Nominatim) Named(ctx context.Context, name string, at Position, radiusMeters int) ([]OSMObject, error) {
	latitudeDelta := float64(radiusMeters) / metersPerDegree
	longitudeDelta := latitudeDelta / math.Max(math.Cos(at.Latitude*math.Pi/180), minCosine)
	values := url.Values{}
	values.Set("q", name)
	values.Set("viewbox", strings.Join([]string{
		formatDegrees(at.Longitude - longitudeDelta), formatDegrees(at.Latitude + latitudeDelta),
		formatDegrees(at.Longitude + longitudeDelta), formatDegrees(at.Latitude - latitudeDelta),
	}, ","))
	values.Set("bounded", "1")
	values.Set("limit", strconv.Itoa(namedLimit))
	return n.ask(ctx, "/search", values)
}

const (
	// namedLimit is how many objects a search by name returns: a few namesakes side by side at most.
	namedLimit = 10
	// minCosine keeps the square finite near the poles, where a degree of longitude shrinks to nothing.
	minCosine = 0.01
)

func formatDegrees(degrees float64) string {
	return strconv.FormatFloat(degrees, 'f', -1, 64)
}

// ask calls a route with the tags and every name of the objects, and merges them: the names first, then the tags.
func (n *Nominatim) ask(ctx context.Context, path string, values url.Values) ([]OSMObject, error) {
	values.Set("format", "jsonv2")
	values.Set("extratags", "1")
	values.Set("namedetails", "1")
	var answer []nominatimPlace
	if err := n.client.get(ctx, n.baseURL+path+"?"+values.Encode(), nil, &answer); err != nil {
		return nil, fmt.Errorf("nominatim: %w", err)
	}
	objects := make([]OSMObject, 0, len(answer))
	for _, place := range answer {
		if !slices.Contains([]string{"node", "way", "relation"}, place.OSMType) {
			continue
		}
		tags := make(map[string]string, len(place.NameDetails)+len(place.ExtraTags)+1)
		for key, value := range place.NameDetails {
			tags[key] = value
		}
		for key, value := range place.ExtraTags {
			tags[key] = value
		}
		if _, named := tags["name"]; !named && place.Name != "" {
			tags["name"] = place.Name
		}
		objects = append(objects, OSMObject{Type: place.OSMType, ID: place.OSMID, Tags: tags})
	}
	return objects, nil
}
