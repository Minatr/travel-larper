package config

import "time"

// Settings of the country fact sheet and of the external services it calls.
const (
	// CountryInfoCacheTTL is how long a country's Wikivoyage summary is kept: it changes rarely.
	CountryInfoCacheTTL = 7 * 24 * time.Hour
	// CountryInfoStaleTTL is how long an expired answer is still served when its source fails, rather than nothing.
	CountryInfoStaleTTL = 30 * 24 * time.Hour
	// ExternalRequestTimeout caps one call to an external service, so that a slow source never holds a page.
	ExternalRequestTimeout = 5 * time.Second
	// ExternalMinInterval paces the calls to each external service: one per second at most.
	ExternalMinInterval = time.Second
	// ExternalMaxWait is the longest a call waits for its turn; past it, the page goes on without that service.
	ExternalMaxWait = 3 * time.Second
	// APICallRecordTimeout caps the write of one counted call: past it, the row is given up rather than kept waiting.
	APICallRecordTimeout = 2 * time.Second
	// ExternalMaxResponseBytes caps what is read from a service: our answers weigh a few kilobytes.
	ExternalMaxResponseBytes = 1 << 20
	// CountryNoteMaxLength caps a user's note on a country, in characters: room for a long page of tips.
	CountryNoteMaxLength = 5000
	// CountryInfoRateLimitPerMinute is per IP: far above a visitor going from country to country, it stops a script
	// filling the Wikivoyage queue.
	CountryInfoRateLimitPerMinute = 30
	// ExternalDefaultBackoff is how long to stop calling a service that answered 429 without Retry-After.
	ExternalDefaultBackoff = time.Minute
	// ExternalUserAgent names the app to the services: Wikimedia blocks requests without a contact.
	ExternalUserAgent = "TravelLarper/1.0 (https://github.com/Minatr/travel-larper)"
)
