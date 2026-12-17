package services

import (
	"fmt"
	"sync"

	"github.com/ringsaturn/tzf/v2"
)

// TimeZoneFinder gives the IANA time zone of a position ("Europe/Paris"), empty where it knows none.
type TimeZoneFinder interface {
	TimeZoneAt(latitude, longitude float64) (string, error)
}

// LazyTimeZones finds time zones with tzf, whose boundaries are compiled into the binary: no network call. Its finder
// is built on the first call, not at startup, since it keeps about 13 MiB of heap and takes a moment to build; it is
// then shared by every call, and safe for concurrent use. Its simplified boundaries stay within about 111 m of the
// real ones, close enough for opening hours.
type LazyTimeZones struct {
	once   sync.Once
	finder tzf.F
	err    error
}

// TimeZoneAt answers the time zone of a position, building the finder on the first call.
func (z *LazyTimeZones) TimeZoneAt(latitude, longitude float64) (string, error) {
	z.once.Do(func() {
		z.finder, z.err = tzf.NewDefaultFinder()
	})
	if z.err != nil {
		return "", fmt.Errorf("build time zone finder: %w", z.err)
	}
	// tzf takes the longitude first.
	return z.finder.GetTimezoneName(longitude, latitude), nil
}
