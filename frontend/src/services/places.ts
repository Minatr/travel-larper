import type { Place, PlaceInput, PlaceUpdate } from '../models/place.ts'
import { readErrorCode } from './apiError.ts'

const HTTP_NOT_FOUND = 404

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
