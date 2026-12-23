import type { OsmInfo, Place, PlaceInput, PlaceUpdate, Week } from '../models/place.ts'
import { readErrorCode } from './apiError.ts'

const HTTP_NOT_FOUND = 404
const HTTP_CONFLICT = 409

/** Loads the places of the user's library on the map of the country `code` (upper case), oldest first. */
export async function fetchPlaces(code: string, signal?: AbortSignal): Promise<Place[]> {
  const response = await fetch(`/api/places?country=${encodeURIComponent(code)}`, { signal })
  if (!response.ok) {
    throw new Error(`${code} places failed to load (HTTP ${response.status})`)
  }
  return (await response.json()) as Place[]
}

/** Loads the whole library of the user, by country then oldest first. */
export async function fetchAllPlaces(signal?: AbortSignal): Promise<Place[]> {
  const response = await fetch('/api/places', { signal })
  if (!response.ok) {
    throw new Error(`places failed to load (HTTP ${response.status})`)
  }
  return (await response.json()) as Place[]
}

/**
 * Why a place was not saved: `invalid` when the API refused what was typed, `failed` for anything else (unreachable,
 * server error, session ended), worth trying again.
 */
export type PlaceSaveError = 'invalid' | 'failed'

/** Adds a place to the user's library. Never throws: the place as saved, or why it was not. */
export async function createPlace(
  input: PlaceInput,
): Promise<{ ok: true; place: Place } | { ok: false; error: PlaceSaveError }> {
  try {
    const response = await fetch('/api/places', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (response.ok) {
      return { ok: true, place: (await response.json()) as Place }
    }
    const code = await readErrorCode(response)
    console.error(`place failed to save (HTTP ${response.status}, ${code})`)
    return { ok: false, error: code === 'invalid_place' ? 'invalid' : 'failed' }
  } catch (error) {
    console.error('place failed to save', error)
    return { ok: false, error: 'failed' }
  }
}

/**
 * Why a change to a place failed: `gone` when the place no longer exists (deleted elsewhere), `invalid` when the API
 * refused what was typed, `failed` otherwise.
 */
export type PlaceChangeError = 'gone' | 'invalid' | 'failed'

/** Changes some fields of one of the user's places. Never throws: the place as saved, or why it was not. */
export async function updatePlace(
  id: string,
  changes: PlaceUpdate,
): Promise<{ ok: true; place: Place } | { ok: false; error: PlaceChangeError }> {
  const result = await send(`/api/places/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  })
  return result.ok ? { ok: true, place: (await result.response.json()) as Place } : result
}

/** Deletes one of the user's places, from the library and every trip. Never throws: done, or why not. */
export async function deletePlace(id: string): Promise<{ ok: true } | { ok: false; error: PlaceChangeError }> {
  const result = await send(`/api/places/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return result.ok ? { ok: true } : result
}

/** Sets the hours of one of the user's places by hand, one week all year. Never throws: the place, or why not. */
export async function setPlaceHours(
  id: string,
  days: Week,
): Promise<{ ok: true; place: Place } | { ok: false; error: PlaceChangeError }> {
  const result = await send(`/api/places/${encodeURIComponent(id)}/hours`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ days }),
  })
  return result.ok ? { ok: true, place: (await result.response.json()) as Place } : result
}

/**
 * Forgets the hours of one of the user's places, set by hand or not: they are looked up in OpenStreetMap again
 * afterwards. Never throws: the place as saved, or why not.
 */
export async function deletePlaceHours(
  id: string,
): Promise<{ ok: true; place: Place } | { ok: false; error: PlaceChangeError }> {
  const result = await send(`/api/places/${encodeURIComponent(id)}/hours`, { method: 'DELETE' })
  return result.ok ? { ok: true, place: (await result.response.json()) as Place } : result
}

/**
 * Why the hours of a place were not looked up: `gone` (deleted elsewhere), `manual` (set by hand meanwhile, kept),
 * `dailyLimit` (the day's lookups used up), `failed` otherwise (OpenStreetMap unreachable or busy), worth trying again.
 */
export type HoursLookupError = 'gone' | 'manual' | 'dailyLimit' | 'failed'

/** Looks up the opening hours of one of the user's places in OpenStreetMap, which saves them. Never throws. */
export async function lookupPlaceHours(
  id: string,
): Promise<{ ok: true; place: Place } | { ok: false; error: HoursLookupError }> {
  try {
    const response = await fetch(`/api/places/${encodeURIComponent(id)}/hours/lookup`, { method: 'POST' })
    if (response.ok) {
      return { ok: true, place: (await response.json()) as Place }
    }
    const code = await readErrorCode(response)
    if (response.status === HTTP_NOT_FOUND) {
      return { ok: false, error: 'gone' }
    }
    if (response.status === HTTP_CONFLICT) {
      return { ok: false, error: 'manual' }
    }
    console.error(`hours lookup failed (HTTP ${response.status}, ${code})`)
    return { ok: false, error: code === 'daily_limit' ? 'dailyLimit' : 'failed' }
  } catch (error) {
    console.error('hours lookup failed', error)
    return { ok: false, error: 'failed' }
  }
}

/** What OpenStreetMap is asked about a place not saved yet: the object it was found as, or its name right there. */
export type OsmTarget = { osmRef: string } | { latitude: number; longitude: number; name: string }

/**
 * What OpenStreetMap tells of a place about to be added, offered in its form; null when the API cannot tell (the
 * fields stay to fill by hand). Throws only when aborted.
 */
export async function fetchOsmInfo(target: OsmTarget, signal?: AbortSignal): Promise<OsmInfo | null> {
  const query =
    'osmRef' in target
      ? new URLSearchParams({ osmRef: target.osmRef })
      : new URLSearchParams({ lat: String(target.latitude), lon: String(target.longitude), name: target.name })
  try {
    const response = await fetch(`/api/places/osm-info?${query.toString()}`, { signal })
    if (!response.ok) {
      console.error(`place OSM info failed (HTTP ${response.status}, ${await readErrorCode(response)})`)
      return null
    }
    return (await response.json()) as OsmInfo
  } catch (error) {
    if (signal?.aborted) {
      throw error
    }
    console.error('place OSM info failed', error)
    return null
  }
}

// A change to a place: the response when it succeeded, `gone` when the API answers 404, `failed` otherwise.
async function send(
  url: string,
  init: RequestInit,
): Promise<{ ok: true; response: Response } | { ok: false; error: PlaceChangeError }> {
  try {
    const response = await fetch(url, init)
    if (response.ok) {
      return { ok: true, response }
    }
    const code = await readErrorCode(response)
    console.error(`place change failed (HTTP ${response.status}, ${code})`)
    if (response.status === HTTP_NOT_FOUND) {
      return { ok: false, error: 'gone' }
    }
    return { ok: false, error: code === 'invalid_place' ? 'invalid' : 'failed' }
  } catch (error) {
    console.error('place change failed', error)
    return { ok: false, error: 'failed' }
  }
}
