package config

import "time"

// Settings of the opening hours looked up in OpenStreetMap, by Overpass.
const (
	// OverpassMinInterval paces the calls to Overpass for the whole app: one a second at most, a lookup per place added
	// being far below its public server's 10,000 queries a day.
	OverpassMinInterval = time.Second
	// OverpassMaxWait is the longest a lookup waits for its turn: past it, "not answering", and the sheet offers to try
	// again.
	OverpassMaxWait = 2 * time.Second
	// OverpassQueryTimeoutSeconds is how long its server may run a query: below ExternalRequestTimeout, so that it
	// gives up first. A lookup reads one object, or the few named ones within 50 m.
	OverpassQueryTimeoutSeconds = 4
	// PlaceHoursMatchRadiusMeters is how near an object of the same name must be to stand for a place without an
	// OpenStreetMap reference (a pin, a Google Maps link): 50 m, the place rather than a namesake down the street.
	PlaceHoursMatchRadiusMeters = 50
	// PlaceHoursKeyDecimals rounds a place's position in the cache key: 4 decimals, about 10 m, well within the radius.
	PlaceHoursKeyDecimals = 4
	// PlaceHoursCacheTTL is how long an answer is kept: hours change a few times a year, and the user can set them.
	PlaceHoursCacheTTL = 7 * 24 * time.Hour
	// PlaceHoursStaleTTL is how long an expired answer is still served when Overpass fails, rather than nothing.
	PlaceHoursStaleTTL = 30 * 24 * time.Hour
	// PlaceHoursCacheMaxEntries bounds the cache: one entry per place looked up, a few hundred bytes each.
	PlaceHoursCacheMaxEntries = 10000
	// PlaceHoursDailyLimit caps the calls to Overpass of one account over the last 24 hours: one per place added, and
	// one each time the hours are set back to automatic; the answers of the cache do not count.
	// TODO(TL-94): let the admin set it.
	PlaceHoursDailyLimit = 200
	// PlaceHoursDailyWindow is the span PlaceHoursDailyLimit counts over: sliding, so no time zone is involved.
	PlaceHoursDailyWindow = 24 * time.Hour
)
