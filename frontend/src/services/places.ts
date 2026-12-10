import type { Place, PlaceInput } from '../models/place.ts'
import { readErrorCode } from './apiError.ts'

/** Loads the places of the user's library on the map of the country `code` (upper case), oldest first. */
export async function fetchPlaces(code: string, signal?: AbortSignal): Promise<Place[]> {
  const response = await fetch(`/api/places?country=${encodeURIComponent(code)}`, { signal })
  if (!response.ok) {
    throw new Error(`${code} places failed to load (HTTP ${response.status})`)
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
