/*
 * Links to Google Maps, free and keyless: no API, no quota. On a phone, they open the Google Maps app when installed.
 */
import type { Position } from './placeDraft.ts'

const GOOGLE_MAPS_URL = 'https://www.google.com/maps'

// Searching around a place: its streets and a few blocks around, as Google Maps shows a search there.
const EXPLORE_ZOOM = 15

/** The kinds of places to look for around a place, in Google Maps, one search each: it searches one text at a time. */
export const EXPLORE_KINDS = [
  'restaurants',
  'cafes',
  'bars',
  'supermarkets',
  'pharmacies',
  'atms',
  'museums',
  'parks',
] as const

/** A kind of places to look for around a place. */
export type ExploreKind = (typeof EXPLORE_KINDS)[number]

/**
 * The way to `destination` from where the user is, in Google Maps (documented link). By its coordinates rather than
 * its address: exactly the pin, even for a place without one.
 */
export function directionsUrl({ latitude, longitude }: Position): string {
  return `${GOOGLE_MAPS_URL}/dir/?api=1&destination=${latitude},${longitude}`
}

/**
 * A Google Maps search for `query` ("restaurants") centered on `center`. Not documented: the documented search link
 * takes no center, and searches around the user instead.
 */
export function searchAroundUrl(query: string, { latitude, longitude }: Position): string {
  return `${GOOGLE_MAPS_URL}/search/${encodeURIComponent(query)}/@${latitude},${longitude},${EXPLORE_ZOOM}z`
}
