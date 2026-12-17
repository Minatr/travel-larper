package external

import (
	"context"
	"fmt"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// OverpassURL is the main public Overpass server: free and without a key; its policy asks for fewer than 10,000
// queries a day and a User-Agent naming the app.
const OverpassURL = "https://overpass-api.de/api/interpreter" //nolint:gosec // "pass" of Overpass, not a password.

// osmObjectTypes are the kinds of OpenStreetMap objects a query may name.
var osmObjectTypes = []string{"node", "way", "relation"}

// OSMObject is an object of OpenStreetMap with its tags (name, opening_hours, website…).
type OSMObject struct {
	Type string
	ID   int64
	Tags map[string]string
}

// Overpass reads objects of OpenStreetMap with their tags.
type Overpass struct {
	client  *jsonClient
	baseURL string
	// queryTimeoutSeconds is how long the server may run a query: below the client's timeout, so that it gives up
	// first and says so.
	queryTimeoutSeconds int
}

// NewOverpass creates an Overpass client; baseURL is OverpassURL outside tests.
func NewOverpass(baseURL string, queryTimeoutSeconds int, options Options) *Overpass {
	return &Overpass{client: newJSONClient(options), baseURL: baseURL, queryTimeoutSeconds: queryTimeoutSeconds}
}

type overpassAnswer struct {
	// Remark is set when the query failed on the server (timeout, out of memory), with a 200 all the same.
	Remark   string `json:"remark"`
	Elements []struct {
		Type string            `json:"type"`
		ID   int64             `json:"id"`
		Tags map[string]string `json:"tags"`
	} `json:"elements"`
}

// Object returns the object objectType ("node", "way" or "relation") numbered id: none when it no longer exists.
func (o *Overpass) Object(ctx context.Context, objectType string, id int64) ([]OSMObject, error) {
	// Written into the query: only one of the known words, never the caller's text.
	if !slices.Contains(osmObjectTypes, objectType) || id <= 0 {
		return nil, fmt.Errorf("overpass: object %s/%d: %w", objectType, id, ErrInvalidRequest)
	}
	return o.query(ctx, fmt.Sprintf("%s(%d);out tags;", objectType, id))
}

// NamedAround returns the named objects within radiusMeters of `at` that have opening hours or a website: the shops,
// museums and restaurants, without the streets and buildings around.
func (o *Overpass) NamedAround(ctx context.Context, at Position, radiusMeters int) ([]OSMObject, error) {
	around := fmt.Sprintf("(around:%d,%s,%s)", radiusMeters, formatDegrees(at.Latitude), formatDegrees(at.Longitude))
	return o.query(ctx, `(nwr`+around+`["name"]["opening_hours"];nwr`+around+`["name"]["website"];);out tags;`)
}

func formatDegrees(degrees float64) string {
	return strconv.FormatFloat(degrees, 'f', -1, 64)
}

func (o *Overpass) query(ctx context.Context, statements string) ([]OSMObject, error) {
	query := fmt.Sprintf("[out:json][timeout:%d];%s", o.queryTimeoutSeconds, statements)
	var answer overpassAnswer
	if err := o.client.get(ctx, o.baseURL+"?data="+url.QueryEscape(query), nil, &answer); err != nil {
		return nil, fmt.Errorf("overpass: %w", err)
	}
	if strings.Contains(answer.Remark, "error") {
		return nil, fmt.Errorf("overpass: %s: %w", answer.Remark, ErrInvalidResponse)
	}
	objects := make([]OSMObject, 0, len(answer.Elements))
	for _, element := range answer.Elements {
		objects = append(objects, OSMObject{Type: element.Type, ID: element.ID, Tags: element.Tags})
	}
	return objects, nil
}
