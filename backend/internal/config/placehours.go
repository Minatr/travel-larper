package config

import "time"

// Settings of the opening hours and practical details looked up in OpenStreetMap, by Nominatim.
const (
	// NominatimMinInterval paces the calls to Nominatim for the whole app: one a second at most, as its policy asks.
	NominatimMinInterval = time.Second
	// NominatimMaxWait is the longest a lookup waits for its turn: past it, "not answering", and the sheet offers to
	// try again.
	NominatimMaxWait = 2 * time.Second
	// PlaceHoursMatchRadiusMeters is how near an object of the same name must be to stand for a place without an
	// OpenStreetMap reference (a pin, a Google Maps link): 50 m, the place rather than a namesake down the street.
	PlaceHoursMatchRadiusMeters = 50
	// PlaceHoursKeyDecimals rounds a place's position in the cache key: 4 decimals, about 10 m, well within the radius.
	PlaceHoursKeyDecimals = 4
	// PlaceHoursCacheTTL is how long an answer is kept: hours change a few times a year, and the user can set them.
	PlaceHoursCacheTTL = 7 * 24 * time.Hour
	// PlaceHoursStaleTTL is how long an expired answer is still served when Nominatim fails, rather than nothing.
	PlaceHoursStaleTTL = 30 * 24 * time.Hour
	// PlaceHoursCacheMaxEntries bounds the cache: one entry per place looked up, a few hundred bytes each.
	PlaceHoursCacheMaxEntries = 10000
	// PlaceHoursDailyLimit caps the calls to Nominatim of one account over the last 24 hours: one per place added, and
	// one each time the hours are set back to automatic; the answers of the cache do not count.
	// TODO(TL-94): let the admin set it.
	PlaceHoursDailyLimit = 200
	// PlaceHoursDailyWindow is the span PlaceHoursDailyLimit counts over: sliding, so no time zone is involved.
	PlaceHoursDailyWindow = 24 * time.Hour
)
