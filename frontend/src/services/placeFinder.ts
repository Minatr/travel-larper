import type { Position } from '../lib/placeDraft.ts'
import type { ApiErrorCode } from '../models/error.ts'
import type { FoundPlace, LinkedPlace, PlaceAddress } from '../models/place.ts'
import { readErrorCode } from './apiError.ts'

/** The languages the place search answers in: the app's. */
export type SearchLanguage = 'en' | 'fr'

/**
 * Why the search did not answer: `dailyLimit` when the account made too many searches today, `unavailable` for
 * anything else (Photon down or busy, too many searches in a minute, network), worth trying again later.
 */
export type SearchError = 'dailyLimit' | 'unavailable'

/** An answer of the search, or why there is none. */
export type SearchResult<T, E = SearchError> = { ok: true; value: T } | { ok: false; error: E }

/**
 * Why a Google Maps link gave no place: `notAPlace` for a link to no precise place (a route, a list, a search),
 * `dailyLimit` when the account read too many short links today, `unavailable` for anything else (Google not
 * answering, too many links in a minute, network).
 */
export type LinkError = 'notAPlace' | SearchError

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
  return get<FoundPlace[]>(`/api/places/search?${params.toString()}`, signal, searchError)
}

/**
 * Reads the place of the Google Maps link in `text` (words around it are ignored). Never throws but an AbortError.
 */
export function readMapsLink(
  text: string,
  language: SearchLanguage,
  signal: AbortSignal,
): Promise<SearchResult<LinkedPlace, LinkError>> {
  const params = new URLSearchParams({ url: text, lang: language })
  return get<LinkedPlace, LinkError>(`/api/places/google-link?${params.toString()}`, signal, (code) =>
    code === 'not_a_place' ? 'notAPlace' : searchError(code),
  )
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
  const result = await get<PlaceAddress>(`/api/places/address?${params.toString()}`, signal, searchError)
  if (!result.ok) {
    return result
  }
  const { label, city } = result.value
  return { ok: true, value: label === undefined ? null : { label, city: city ?? '' } }
}

function positionParams({ latitude, longitude }: Position): Record<string, string> {
  return { lat: String(latitude), lon: String(longitude) }
}

// The account's day used up, or anything else, worth trying again later.
function searchError(code: ApiErrorCode | null): SearchError {
  return code === 'daily_limit' ? 'dailyLimit' : 'unavailable'
}

// errorOf turns the API's error code into the caller's reason, null when the API was not reached.
async function get<T, E = SearchError>(
  url: string,
  signal: AbortSignal,
  errorOf: (code: ApiErrorCode | null) => E,
): Promise<SearchResult<T, E>> {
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
    return { ok: false, error: errorOf(null) }
  }
  const code = await readErrorCode(response)
  // Expected now and then: Photon's own limits, the account's, a link to no place.
  console.warn(`place search refused (HTTP ${response.status}, ${code})`)
  return { ok: false, error: errorOf(code) }
}
