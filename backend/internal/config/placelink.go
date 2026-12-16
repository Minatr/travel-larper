package config

import "time"

// Settings of the places read from a Google Maps link.
const (
	// GoogleMapsMinInterval paces the calls to Google for the whole app: only to read where a short link leads, no API
	// and no quota, but nothing to hammer either.
	GoogleMapsMinInterval = 200 * time.Millisecond
	// GoogleMapsMaxWait is the longest a link waits for its turn: past it, "not answering".
	GoogleMapsMaxWait = time.Second
	// GoogleLinkMaxLength bounds the text pasted, in characters: a long Google Maps link is a few hundred.
	GoogleLinkMaxLength = 2000
	// GoogleLinkCacheTTL is how long a short link's target is kept: a shared link always leads to the same place.
	GoogleLinkCacheTTL = 30 * 24 * time.Hour
	// GoogleLinkCacheMaxEntries bounds the cache of short links: a few hundred bytes each, a few megabytes at most.
	GoogleLinkCacheMaxEntries = 10000
	// GoogleLinkMatchRadiusMeters is how near a place Photon finds under the link's name must be to give its category
	// and address: 100 m, the place itself rather than a namesake down the street.
	GoogleLinkMatchRadiusMeters = 100
	// GoogleLinkDailyLimit caps the calls to Google of one account over the last 24 hours, like Photon's: links pasted
	// one by one, far below 100 a day; the answers of the cache do not count.
	// TODO(TL-94): let the admin set it.
	GoogleLinkDailyLimit = 100
	// GoogleLinkDailyWindow is the span GoogleLinkDailyLimit counts over: sliding, so no time zone is involved.
	GoogleLinkDailyWindow = 24 * time.Hour
)
