package services

import (
	"errors"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"github.com/Minatr/travel-larper/backend/internal/external"
)

// Errors of a Google Maps link.
var (
	// ErrInvalidLink is a text holding no link, or a link to another site than Google Maps.
	ErrInvalidLink = errors.New("not a google maps link")
	// ErrNotAPlace is a Google Maps link to no precise place: a route, a list, a search, a mere view of the map.
	ErrNotAPlace = errors.New("google maps link to no place")
)

// mapsLink is a Google Maps link read from a pasted text: a short one, to ask Google where it leads, or a long one.
type mapsLink struct {
	short bool
	url   *url.URL
}

// linkedPoint is what a long Google Maps link tells of its place: its position, and its name when it has one.
type linkedPoint struct {
	name     string
	position external.Position
}

var (
	// linkPattern finds the link in a pasted text: Android shares "Musée du Louvre https://maps.app.goo.gl/…".
	linkPattern = regexp.MustCompile(`https?://\S+`)
	// placePositionPattern is the place's own position in the data of a link (`!3d48.86!4d2.33`); `@` is the view's.
	placePositionPattern = regexp.MustCompile(`!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)`)
	viewPositionPattern  = regexp.MustCompile(`@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)`)
	// coordinatesPattern is a position written "48.8584,2.2945" (spaces or + allowed after the comma).
	coordinatesPattern = regexp.MustCompile(`^\s*(-?\d+(?:\.\d+)?)\s*,[\s+]*(-?\d+(?:\.\d+)?)\s*$`)
	// googleDomainPattern is a domain of Google: google.com, google.fr, google.co.uk, google.com.au…
	googleDomainPattern = regexp.MustCompile(`^google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$`)
)

// googleShortLinkPrefix is the path of the former short links on goo.gl, which also shortens other things than maps.
const googleShortLinkPrefix = "/maps/"

// parseMapsLink finds the Google Maps link in text. ErrInvalidLink without one.
func parseMapsLink(text string) (mapsLink, error) {
	found := linkPattern.FindString(text)
	if found == "" {
		return mapsLink{}, ErrInvalidLink
	}
	link, err := url.Parse(found)
	if err != nil {
		return mapsLink{}, ErrInvalidLink
	}
	if isShortMapsLink(link) {
		// Only its path: whatever else was pasted never reaches the request to Google.
		return mapsLink{short: true, url: &url.URL{Scheme: "https", Host: link.Hostname(), Path: link.Path}}, nil
	}
	if isLongMapsLink(link) {
		return mapsLink{url: link}, nil
	}
	return mapsLink{}, ErrInvalidLink
}

// isShortMapsLink tells a link of the "Share" button: maps.app.goo.gl/<id>, or the former goo.gl/maps/<id>.
func isShortMapsLink(link *url.URL) bool {
	switch strings.ToLower(link.Hostname()) {
	case "maps.app.goo.gl":
		return len(link.Path) > 1
	case "goo.gl":
		return strings.HasPrefix(link.Path, googleShortLinkPrefix) && len(link.Path) > len(googleShortLinkPrefix)
	default:
		return false
	}
}

// isLongMapsLink tells a link to Google Maps itself: google.<domain>/maps…, or maps.google.<domain>.
func isLongMapsLink(link *url.URL) bool {
	if link.Scheme != "https" && link.Scheme != "http" {
		return false
	}
	host := strings.TrimPrefix(strings.ToLower(link.Hostname()), "www.")
	if domain, ok := strings.CutPrefix(host, "maps."); ok {
		return googleDomainPattern.MatchString(domain)
	}
	return googleDomainPattern.MatchString(host) && (link.Path == "/maps" || strings.HasPrefix(link.Path, "/maps/"))
}

// pointOfMapsLink reads the place of a long Google Maps link. ErrNotAPlace when it shows no precise place: a route,
// a list, a search by words, a mere view of the map.
func pointOfMapsLink(link *url.URL) (linkedPoint, error) {
	path := strings.TrimPrefix(link.Path, "/maps")
	switch {
	case strings.HasPrefix(path, "/place/"):
		return pointOfPlacePath(link, strings.TrimPrefix(path, "/place/"))
	case strings.HasPrefix(path, "/search/"):
		// "/maps/search/48.85,+2.29": a position; anything else is a search by words.
		segment, _, _ := strings.Cut(strings.TrimPrefix(path, "/search/"), "/")
		if position, ok := parseCoordinates(unescapePathSegment(segment)); ok {
			return linkedPoint{position: position}, nil
		}
	}
	query := link.Query()
	for _, key := range []string{"q", "query", "ll"} {
		if position, ok := parseCoordinates(query.Get(key)); ok {
			return linkedPoint{position: position}, nil
		}
	}
	return linkedPoint{}, ErrNotAPlace
}

// pointOfPlacePath reads "/maps/place/<name>/@<view>/data=…": the name, and the place's own position, else the view's
// center. A dropped pin is named by its coordinates: it has no name.
func pointOfPlacePath(link *url.URL, rest string) (linkedPoint, error) {
	segment, _, _ := strings.Cut(rest, "/")
	name := unescapePathSegment(segment)
	if position, ok := parseCoordinates(name); ok {
		return linkedPoint{position: position}, nil
	}
	if strings.ContainsRune(name, '°') {
		name = ""
	}
	// Searched in the escaped path: the data of the link is a path segment of its own.
	whole := link.EscapedPath()
	for _, pattern := range []*regexp.Regexp{placePositionPattern, viewPositionPattern} {
		if match := pattern.FindStringSubmatch(whole); match != nil {
			if position, ok := positionOf(match[1], match[2]); ok {
				return linkedPoint{name: name, position: position}, nil
			}
		}
	}
	return linkedPoint{}, ErrNotAPlace
}

// unescapePathSegment decodes a segment of a link's path, where Google writes spaces as "+".
func unescapePathSegment(segment string) string {
	decoded, err := url.PathUnescape(strings.ReplaceAll(segment, "+", " "))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(decoded)
}

// parseCoordinates reads "48.8584,2.2945" as a position, if it is one.
func parseCoordinates(text string) (external.Position, bool) {
	match := coordinatesPattern.FindStringSubmatch(text)
	if match == nil {
		return external.Position{}, false
	}
	return positionOf(match[1], match[2])
}

func positionOf(latitudeText, longitudeText string) (external.Position, bool) {
	latitude, latitudeErr := strconv.ParseFloat(latitudeText, 64)
	longitude, longitudeErr := strconv.ParseFloat(longitudeText, 64)
	if latitudeErr != nil || longitudeErr != nil || !validPosition(latitude, longitude) {
		return external.Position{}, false
	}
	return external.Position{Latitude: latitude, Longitude: longitude}, true
}
