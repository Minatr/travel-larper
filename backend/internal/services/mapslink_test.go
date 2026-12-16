package services

import (
	"errors"
	"testing"

	"github.com/Minatr/travel-larper/backend/internal/external"
)

func TestParseMapsLink(t *testing.T) {
	tests := []struct {
		name      string
		text      string
		wantShort bool
		wantURL   string
		wantErr   error
	}{
		{
			name:      "a short link, shared with its name around it",
			text:      "Musée du Louvre\nhttps://maps.app.goo.gl/AbC123?g_st=ic",
			wantShort: true,
			wantURL:   "https://maps.app.goo.gl/AbC123",
		},
		{
			name:      "a former short link",
			text:      "https://goo.gl/maps/xyz",
			wantShort: true,
			wantURL:   "https://goo.gl/maps/xyz",
		},
		{
			name:    "a long link of another Google domain",
			text:    "https://www.google.co.uk/maps/place/Big+Ben/@51.5,-0.12,17z",
			wantURL: "https://www.google.co.uk/maps/place/Big+Ben/@51.5,-0.12,17z",
		},
		{
			name:    "maps.google",
			text:    "https://maps.google.com/?q=48.85,2.29",
			wantURL: "https://maps.google.com/?q=48.85,2.29",
		},
		{name: "no link", text: "Louvre", wantErr: ErrInvalidLink},
		{name: "another site", text: "https://www.tripadvisor.fr/Attraction-Louvre", wantErr: ErrInvalidLink},
		{name: "goo.gl, not for maps", text: "https://goo.gl/photos/xyz", wantErr: ErrInvalidLink},
		{name: "Google, not Maps", text: "https://www.google.com/search?q=louvre", wantErr: ErrInvalidLink},
		{name: "a look-alike domain", text: "https://google.evil.com/maps/place/x/@1,2", wantErr: ErrInvalidLink},
		{name: "a short link without its id", text: "https://maps.app.goo.gl/", wantErr: ErrInvalidLink},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			link, err := parseMapsLink(tt.text)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("parseMapsLink() error = %v, want %v", err, tt.wantErr)
			}
			if err == nil && (link.short != tt.wantShort || link.url.String() != tt.wantURL) {
				t.Fatalf("parseMapsLink() = %v %s, want %v %s", link.short, link.url, tt.wantShort, tt.wantURL)
			}
		})
	}
}

func TestPointOfMapsLink(t *testing.T) {
	louvreAt := external.Position{Latitude: 48.8606111, Longitude: 2.337644}
	tests := []struct {
		name    string
		link    string
		want    linkedPoint
		wantErr error
	}{
		{
			name: "a place: its name, and its own position rather than the view's",
			link: "https://www.google.com/maps/place/Mus%C3%A9e+du+Louvre/@48.86,2.33,17z/" +
				"data=!3m1!4b1!4m6!3m5!1s0x47e66e2964e34e2d:0x8ddca9ee380ef7e0" +
				"!8m2!3d48.8606111!4d2.337644!16zL20vMDRnZHI",
			want: linkedPoint{name: "Musée du Louvre", position: louvreAt},
		},
		{
			name: "a place without data: the view's center",
			link: "https://www.google.fr/maps/place/Tour+Eiffel/@48.8583701,2.2944813,17z",
			want: linkedPoint{
				name:     "Tour Eiffel",
				position: external.Position{Latitude: 48.8583701, Longitude: 2.2944813},
			},
		},
		{
			name: "a dropped pin, named by its degrees: no name",
			link: "https://www.google.com/maps/place/48%C2%B051'38.2%22N+2%C2%B020'15.5%22E/@48.86,2.33,17z/" +
				"data=!3m1!4b1!4m4!3m3!8m2!3d48.8606111!4d2.337644",
			want: linkedPoint{position: louvreAt},
		},
		{
			name: "a place named by its coordinates",
			link: "https://www.google.com/maps/place/48.8606111,2.337644",
			want: linkedPoint{position: louvreAt},
		},
		{
			name: "a position in q",
			link: "https://maps.google.com/?q=48.8606111,2.337644",
			want: linkedPoint{position: louvreAt},
		},
		{
			name: "the search API with a position",
			link: "https://www.google.com/maps/search/?api=1&query=48.8606111%2C2.337644",
			want: linkedPoint{position: louvreAt},
		},
		{
			name: "a search path with a position",
			link: "https://www.google.com/maps/search/48.8606111,+2.337644",
			want: linkedPoint{position: louvreAt},
		},
		{name: "a route", link: "https://www.google.com/maps/dir/Paris/Lyon/", wantErr: ErrNotAPlace},
		{name: "a search by words", link: "https://www.google.com/maps/search/restaurants", wantErr: ErrNotAPlace},
		{name: "words in q", link: "https://maps.google.com/?q=louvre", wantErr: ErrNotAPlace},
		{name: "a mere view", link: "https://www.google.com/maps/@48.86,2.33,15z", wantErr: ErrNotAPlace},
		{name: "a list", link: "https://www.google.com/maps/@/data=!3m1!4b1!4m3!11m2!2sAbC!3e3", wantErr: ErrNotAPlace},
		{name: "a position out of range", link: "https://maps.google.com/?q=148.86,2.33", wantErr: ErrNotAPlace},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			link, err := parseMapsLink(tt.link)
			if err != nil {
				t.Fatalf("parseMapsLink() error = %v", err)
			}

			point, err := pointOfMapsLink(link.url)

			if !errors.Is(err, tt.wantErr) || point != tt.want {
				t.Fatalf("pointOfMapsLink() = %+v, %v; want %+v, %v", point, err, tt.want, tt.wantErr)
			}
		})
	}
}
