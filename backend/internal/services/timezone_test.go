package services

import (
	"sync"
	"testing"
)

func TestLazyTimeZones(t *testing.T) {
	zones := &LazyTimeZones{}
	tests := []struct {
		name                string
		latitude, longitude float64
		want                string
	}{
		{name: "Paris", latitude: 48.8606, longitude: 2.3376, want: "Europe/Paris"},
		{name: "New York", latitude: 40.7306, longitude: -73.9352, want: "America/New_York"},
		{name: "Martinique", latitude: 14.6415, longitude: -61.0242, want: "America/Martinique"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := zones.TimeZoneAt(tt.latitude, tt.longitude)
			if err != nil || got != tt.want {
				t.Fatalf("TimeZoneAt(%v, %v) = %q, %v; want %q", tt.latitude, tt.longitude, got, err, tt.want)
			}
		})
	}
}

// Several requests may save a place at once: the finder is built once, and shared.
func TestLazyTimeZonesConcurrently(t *testing.T) {
	zones := &LazyTimeZones{}
	var wait sync.WaitGroup
	for range 8 {
		wait.Go(func() {
			if got, err := zones.TimeZoneAt(48.8606, 2.3376); err != nil || got != "Europe/Paris" {
				t.Errorf("TimeZoneAt() = %q, %v; want Europe/Paris", got, err)
			}
		})
	}
	wait.Wait()
}
