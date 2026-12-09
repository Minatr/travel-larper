import type { Place } from '../models/place.ts'

/** Loads the places of the user's library on the map of the country `code` (upper case), oldest first. */
export async function fetchPlaces(code: string, signal?: AbortSignal): Promise<Place[]> {
  const response = await fetch(`/api/places?country=${encodeURIComponent(code)}`, { signal })
  if (!response.ok) {
    throw new Error(`${code} places failed to load (HTTP ${response.status})`)
  }
  return (await response.json()) as Place[]
}
