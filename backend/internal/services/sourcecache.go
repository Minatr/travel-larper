package services

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/Minatr/travel-larper/backend/internal/external"
)

// errSourcePaused is returned while a source that answered 429 is left alone and nothing was cached.
var errSourcePaused = errors.New("source paused after a rate limit")

// sourceCache keeps the answers of an external source in memory. An answer is fresh for ttl; past that, it is fetched
// again, but still served up to staleTTL if the source fails. After a 429, the source is left alone for as long as it
// asked. Simultaneous requests for one key share a single fetch; different keys never wait for each other (the source
// is paced anyway: external.Options). A caller who gives up does not stop the fetch, which still fills the cache for
// the next ones. Its size is bounded by its keys (the countries times the languages), or by maxEntries when the keys
// are free text: past it, the oldest answer goes.
type sourceCache[V any] struct {
	mu          sync.Mutex
	entries     map[string]cacheEntry[V]
	inFlight    map[string]*fetchCall[V]
	ttl         time.Duration
	staleTTL    time.Duration
	maxEntries  int
	pausedUntil time.Time
	now         func() time.Time
}

type cacheEntry[V any] struct {
	value     V
	fetchedAt time.Time
}

// fetchCall is a fetch under way: done is closed once value and err are set.
type fetchCall[V any] struct {
	done  chan struct{}
	value V
	err   error
}

func newSourceCache[V any](ttl, staleTTL time.Duration, now func() time.Time) *sourceCache[V] {
	return &sourceCache[V]{
		entries:  map[string]cacheEntry[V]{},
		inFlight: map[string]*fetchCall[V]{},
		ttl:      ttl,
		staleTTL: staleTTL,
		now:      now,
	}
}

// withMaxEntries bounds the cache to maxEntries answers, for keys typed by the users.
func (c *sourceCache[V]) withMaxEntries(maxEntries int) *sourceCache[V] {
	c.maxEntries = maxEntries
	return c
}

// get returns the answer for key: cached while fresh, fetched otherwise. When fetch fails, or ctx ends first, an answer
// younger than staleTTL is returned instead, with a nil error; fetch logs its own failures. hit tells an answer that
// cost this request no call: fresh in the cache, or brought by a call that another request started.
func (c *sourceCache[V]) get(
	ctx context.Context,
	key string,
	fetch func(context.Context) (V, error),
) (V, bool, error) {
	c.mu.Lock()
	if value, ok := c.lookupLocked(key, c.ttl); ok {
		c.mu.Unlock()
		return value, true, nil
	}
	call, found := c.inFlight[key]
	if !found {
		if c.now().Before(c.pausedUntil) {
			c.mu.Unlock()
			value, err := c.stale(key, errSourcePaused)
			return value, false, err
		}
		call = &fetchCall[V]{done: make(chan struct{})}
		c.inFlight[key] = call
		// Detached from the caller: leaving the page must not waste a call that the next visitors would make again.
		go c.run(context.WithoutCancel(ctx), key, call, fetch)
	}
	c.mu.Unlock()

	select {
	case <-call.done:
		if call.err != nil {
			value, err := c.stale(key, call.err)
			return value, false, err
		}
		return call.value, found, nil
	case <-ctx.Done():
		value, err := c.stale(key, ctx.Err())
		return value, false, err
	}
}

// run fetches key, keeps the answer, or pauses the source after a 429, then wakes up the callers waiting for it.
func (c *sourceCache[V]) run(
	ctx context.Context,
	key string,
	call *fetchCall[V],
	fetch func(context.Context) (V, error),
) {
	value, err := fetch(ctx)

	c.mu.Lock()
	delete(c.inFlight, key)
	var rateLimited *external.RateLimitedError
	switch {
	case err == nil:
		c.makeRoomLocked(key)
		c.entries[key] = cacheEntry[V]{value: value, fetchedAt: c.now()}
	case errors.As(err, &rateLimited):
		c.pausedUntil = c.now().Add(rateLimited.RetryAfter)
	}
	call.value, call.err = value, err
	c.mu.Unlock()
	close(call.done)
}

// makeRoomLocked drops the oldest answer when a new key would go past maxEntries. Linear in the entries, a few
// thousand at most: cheaper than a second index for a call that already waited for a service.
func (c *sourceCache[V]) makeRoomLocked(key string) {
	if _, found := c.entries[key]; found || c.maxEntries <= 0 || len(c.entries) < c.maxEntries {
		return
	}
	oldestKey, oldest := "", time.Time{}
	for entryKey, entry := range c.entries {
		if oldestKey == "" || entry.fetchedAt.Before(oldest) {
			oldestKey, oldest = entryKey, entry.fetchedAt
		}
	}
	delete(c.entries, oldestKey)
}

func (c *sourceCache[V]) lookupLocked(key string, maxAge time.Duration) (V, bool) {
	entry, ok := c.entries[key]
	if !ok || c.now().Sub(entry.fetchedAt) >= maxAge {
		var zero V
		return zero, false
	}
	return entry.value, true
}

func (c *sourceCache[V]) stale(key string, err error) (V, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if value, ok := c.lookupLocked(key, c.staleTTL); ok {
		return value, nil
	}
	var zero V
	return zero, err
}
