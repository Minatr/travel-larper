package external

import (
	"context"
	"fmt"
	"net/url"
	"strconv"
)

// PhotonURL is komoot's public Photon server: free and without a key, but a demo whose fair use is not quantified.
const PhotonURL = "https://photon.komoot.io"

// Position is a point, in degrees.
type Position struct {
	Latitude  float64
	Longitude float64
}

// PhotonPlace is a place of OpenStreetMap as Photon describes it. Every field but the position may be empty.
type PhotonPlace struct {
	Position    Position
	Name        string
	HouseNumber string
	Street      string
	Postcode    string
	City        string
	District    string
	County      string
	State       string
	CountryCode string
	// OSMKey and OSMValue are its main OpenStreetMap tag (amenity=restaurant).
	OSMKey   string
	OSMValue string
	// OSMType ("N" node, "W" way, "R" relation) and OSMID identify its OpenStreetMap object.
	OSMType string
	OSMID   int64
}

// Photon finds places of OpenStreetMap by name or address, and the address of a point.
type Photon struct {
	client  *jsonClient
	baseURL string
}

// NewPhoton creates a Photon client; baseURL is PhotonURL outside tests.
func NewPhoton(baseURL string, options Options) *Photon {
	return &Photon{client: newJSONClient(options), baseURL: baseURL}
}

type photonAnswer struct {
	Features []struct {
		Geometry struct {
			Coordinates []float64 `json:"coordinates"`
		} `json:"geometry"`
		Properties struct {
			Name        string `json:"name"`
			HouseNumber string `json:"housenumber"`
			Street      string `json:"street"`
			Postcode    string `json:"postcode"`
			City        string `json:"city"`
			District    string `json:"district"`
			County      string `json:"county"`
			State       string `json:"state"`
			CountryCode string `json:"countrycode"`
			OSMKey      string `json:"osm_key"`
			OSMValue    string `json:"osm_value"`
			OSMType     string `json:"osm_type"`
			OSMID       int64  `json:"osm_id"`
		} `json:"properties"`
	} `json:"features"`
}

// Search returns at most limit places matching query, those near `near` first, named in language where
// OpenStreetMap knows it (one of the app's). No match is an empty list, not an error.
func (p *Photon) Search(ctx context.Context, query string, near Position, language string, limit int) (
	[]PhotonPlace,
	error,
) {
	values := url.Values{}
	values.Set("q", query)
	values.Set("lang", language)
	values.Set("limit", strconv.Itoa(limit))
	setPosition(values, near)
	return p.get(ctx, "/api?"+values.Encode())
}

// ReverseFilter narrows a reverse search: Limit places at most; only those of Layer ("house": the points that have a
// postal address), within RadiusKm of the point, when set.
type ReverseFilter struct {
	Limit    int
	Layer    string
	RadiusKm float64
}

// Reverse returns the places nearest to `at`, the closest first, as filter allows; an empty list when none (at sea).
func (p *Photon) Reverse(ctx context.Context, at Position, language string, filter ReverseFilter) (
	[]PhotonPlace,
	error,
) {
	values := url.Values{}
	values.Set("lang", language)
	values.Set("limit", strconv.Itoa(filter.Limit))
	if filter.Layer != "" {
		values.Set("layer", filter.Layer)
	}
	if filter.RadiusKm > 0 {
		values.Set("radius", strconv.FormatFloat(filter.RadiusKm, 'f', -1, 64))
	}
	setPosition(values, at)
	return p.get(ctx, "/reverse?"+values.Encode())
}

func setPosition(values url.Values, position Position) {
	values.Set("lat", strconv.FormatFloat(position.Latitude, 'f', -1, 64))
	values.Set("lon", strconv.FormatFloat(position.Longitude, 'f', -1, 64))
}

func (p *Photon) get(ctx context.Context, pathAndQuery string) ([]PhotonPlace, error) {
	var answer photonAnswer
	if err := p.client.get(ctx, p.baseURL+pathAndQuery, nil, &answer); err != nil {
		return nil, fmt.Errorf("photon: %w", err)
	}
	places := make([]PhotonPlace, 0, len(answer.Features))
	for _, feature := range answer.Features {
		// GeoJSON: longitude first. A feature without both is of no use on a map.
		if len(feature.Geometry.Coordinates) < 2 {
			continue
		}
		properties := feature.Properties
		places = append(places, PhotonPlace{
			Position: Position{
				Latitude:  feature.Geometry.Coordinates[1],
				Longitude: feature.Geometry.Coordinates[0],
			},
			Name:        properties.Name,
			HouseNumber: properties.HouseNumber,
			Street:      properties.Street,
			Postcode:    properties.Postcode,
			City:        properties.City,
			District:    properties.District,
			County:      properties.County,
			State:       properties.State,
			CountryCode: properties.CountryCode,
			OSMKey:      properties.OSMKey,
			OSMValue:    properties.OSMValue,
			OSMType:     properties.OSMType,
			OSMID:       properties.OSMID,
		})
	}
	return places, nil
}
