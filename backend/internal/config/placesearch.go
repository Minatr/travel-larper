package config

import "time"

// Settings of the search for new places and of the approximate address under a pin, both by Photon.
const (
	// PhotonMinInterval paces the calls to Photon for the whole app: 5 a second at most. Its public server asks for a
	// "reasonable" use without a figure; typing in the search bar calls it often, hence more than Wikivoyage's 1/s.
	PhotonMinInterval = 200 * time.Millisecond
	// PhotonMaxWait is the longest a search waits for its turn: past it, "not answering" beats a frozen search bar.
	PhotonMaxWait = time.Second
	// PlaceSearchMaxResults caps the places found for one search: more would not fit under the search bar.
	PlaceSearchMaxResults = 10
	// PlaceSearchMinQueryLength and PlaceSearchMaxQueryLength bound what is searched, in characters: fewer than 3 match
	// too much, more than 100 is not a name nor an address.
	PlaceSearchMinQueryLength = 3
	PlaceSearchMaxQueryLength = 100
	// PlaceSearchCacheTTL is how long a search's answer is kept: places do not move, new ones appear slowly. The
	// memory is bounded by PlaceSearchCacheMaxEntries, not by this.
	PlaceSearchCacheTTL = 7 * 24 * time.Hour
	// PlaceAddressCacheTTL is how long the address of a point is kept: streets change even more slowly.
	PlaceAddressCacheTTL = 7 * 24 * time.Hour
	// PlaceSearchStaleTTL is how long an expired answer is still served when Photon fails, rather than nothing.
	PlaceSearchStaleTTL = 30 * 24 * time.Hour
	// PlaceSearchCacheMaxEntries bounds each cache (searches, addresses): the keys are typed by the users. A few
	// kilobytes each, a few tens of megabytes at most.
	PlaceSearchCacheMaxEntries = 10000
	// PlaceSearchAreaDecimals rounds the map's center in a search's cache key: 1 decimal, about 10 km. Two users of the
	// same town share their answers; the results of a search hardly change within 10 km.
	PlaceSearchAreaDecimals = 1
	// PlaceAddressDecimals rounds a point in an address's cache key: 4 decimals, about 10 m.
	PlaceAddressDecimals = 4
	// PlaceAddressHouseRadiusKm is how near a postal address (a number in a street) must be to stand for a pin's:
	// 100 m, a building and its neighbors. Past it, the nearest place of any kind does (a monument, a beach).
	PlaceAddressHouseRadiusKm = 0.1
	// PlaceSearchRateLimitPerMinute is per account, for the search, the address, the Google Maps links and the hours
	// lookups together: far above typing, it stops a script.
	PlaceSearchRateLimitPerMinute = 60
	// PlaceSearchDailyLimit caps the calls to Photon of one account over the last 24 hours, searches and addresses
	// together; the answers of the cache do not count. Far above a day of preparing a trip.
	// TODO(TL-94): let the admin set it.
	PlaceSearchDailyLimit = 500
	// PlaceSearchDailyWindow is the span PlaceSearchDailyLimit counts over: sliding, so no time zone is involved.
	PlaceSearchDailyWindow = 24 * time.Hour
)
