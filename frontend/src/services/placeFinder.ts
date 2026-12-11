import type { Position } from '../lib/placeDraft.ts'
import type { FoundPlace, PlaceAddress } from '../models/place.ts'
import { readErrorCode } from './apiError.ts'

/** The languages the place search answers in: the app's. */
export type SearchLanguage = 'en' | 'fr'

/**
 * Why the search did not answer: `dailyLimit` when the account made too many searches today, `unavailable` for
 * anything else (Photon down or busy, too many searches in a minute, network), worth trying again later.
 */
export type SearchError = 'dailyLimit' | 'unavailable'

/** An answer of the search, or why there is none. */
export type SearchResult<T> = { ok: true; value: T } | { ok: false; error: SearchError }

/**
 * Finds new places by name or address in OpenStreetMap, those near `near` (the map's center) first. Never throws,
 * except an AbortError when `signal` cancels it: a search overtaken by the next letter is dropped, not failed.
 */
export function searchPlaces(
  query: string,
  near: Position,
  language: SearchLanguage,
  signal: AbortSignal,
): Promise<SearchResult<FoundPlace[]>> {
  const params = new URLSearchParams({ q: query, ...positionParams(near), lang: language })
  return get<FoundPlace[]>(`/api/places/search?${params.toString()}`, signal)
}

/** The approximate address of a point: in full, and its town alone (empty when unknown, as for a peak). */
export type KnownAddress = { label: string; city: string }

/** The approximate address of `at`, null when nothing is known there (at sea). Never throws but an AbortError. */
export async function fetchPlaceAddress(
  at: Position,
  language: SearchLanguage,
  signal: AbortSignal,
): Promise<SearchResult<KnownAddress | null>> {
  const params = new URLSearchParams({ ...positionParams(at), lang: language })
  const result = await get<PlaceAddress>(`/api/places/address?${params.toString()}`, signal)
  if (!result.ok) {
    return result
  }
  const { label, city } = result.value
  return { ok: true, value: label === undefined ? null : { label, city: city ?? '' } }
}

function positionParams({ latitude, longitude }: Position): Record<string, string> {
  return { lat: String(latitude), lon: String(longitude) }
}

async function get<T>(url: string, signal: AbortSignal): Promise<SearchResult<T>> {
  let response: Response
  try {
    response = await fetch(url, { signal })
    if (response.ok) {
      return { ok: true, value: (await response.json()) as T }
    }
  } catch (error) {
    if (signal.aborted) {
      throw error
    }
    console.error('place search failed', error)
    return { ok: false, error: 'unavailable' }
  }
  const code = await readErrorCode(response)
  // Expected now and then: Photon's own limits, the account's.
  console.warn(`place search refused (HTTP ${response.status}, ${code})`)
  return { ok: false, error: code === 'daily_limit' ? 'dailyLimit' : 'unavailable' }
}
