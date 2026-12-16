import type { Bounds } from './geo.ts'
import { FULL_TURN_DEGREES } from './geo.ts'
import type { Position } from './placeDraft.ts'

/** Most places listed under the search bar: past that, typing one more letter narrows them. */
export const MAX_FOUND_PLACES = 8

/** `text` as the search compares it: lower case, without accents ("Église" → "eglise"). */
export function searchable(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/** What the search reads of a place: its name, and its address when known ("Chez Paul", "12 Rue Mercière, Lyon"). */
type Searchable = { name: string; address?: string; city?: string }

/**
 * The places whose name or address holds `query`, whatever the case and the accents: those whose name starts with it
 * first, then the others, each group in the list's order; 8 at most. None for a blank query.
 */
export function placesMatching<T extends Searchable>(places: readonly T[], query: string): T[] {
  const wanted = searchable(query.trim())
  if (wanted === '') {
    return []
  }
  const starting: T[] = []
  const containing: T[] = []
  for (const place of places) {
    const name = searchable(place.name)
    if (name.startsWith(wanted)) {
      starting.push(place)
    } else if (name.includes(wanted) || searchable(place.address ?? '').includes(wanted)) {
      containing.push(place)
    }
  }
  return [...starting, ...containing].slice(0, MAX_FOUND_PLACES)
}

/**
 * Where a place found for `query` lies, to show under its name: its address when that is what matched (its name does
 * not tell why it was found), else its town; undefined when unknown.
 */
export function whereIs(place: Searchable, query: string): string | undefined {
  const byName = searchable(place.name).includes(searchable(query.trim()))
  return byName ? place.city : place.address
}

/**
 * Which part of the country's map holds `position`: the id of the distant territory whose frame holds it, or null for
 * the mainland.
 */
export function areaOf(insets: readonly { id: string; bounds: Bounds }[], position: Position): string | null {
  const { longitude, latitude } = position
  const found = insets.find(({ bounds: [west, south, east, north] }) => {
    if (latitude < south || latitude > north) {
      return false
    }
    // A frame across the antimeridian runs past 180°: the point is tried there too.
    return [longitude, longitude + FULL_TURN_DEGREES].some((value) => value >= west && value <= east)
  })
  return found?.id ?? null
}
