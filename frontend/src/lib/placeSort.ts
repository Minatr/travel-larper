import { distanceKm } from './geo.ts'
import { placesToName } from './placeCategories.ts'
import type { Position } from './placeDraft.ts'
import type { Place } from '../models/place.ts'

/**
 * The orders of the list of places: as added with the ones to do absolutely first, by name, or nearest first to the
 * user, to a point chosen on the map or to one of the places.
 */
export const PLACE_SORTS = ['default', 'name', 'nearMe', 'nearPoint', 'nearPlace'] as const

/** An order of the list of places. */
export type PlaceSort = (typeof PLACE_SORTS)[number]

/** Whether `sort` orders by distance, from a point that has to be known first. */
export function sortsByDistance(sort: PlaceSort): boolean {
  return sort === 'nearMe' || sort === 'nearPoint' || sort === 'nearPlace'
}

/**
 * `places` in the order `sort`: by name as `locale` spells it, accents and case aside; nearest to `origin` first, the
 * default order while it is unknown.
 */
export function sortPlaces(
  places: readonly Place[],
  sort: PlaceSort,
  origin: Position | null,
  locale: string,
): Place[] {
  if (sort === 'name') {
    const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true })
    return [...places].sort((first, second) => collator.compare(first.name, second.name))
  }
  if (sortsByDistance(sort) && origin !== null) {
    const distances = new Map(places.map((place) => [place.id, distanceMeters(origin, place)]))
    return [...places].sort((first, second) => (distances.get(first.id) ?? 0) - (distances.get(second.id) ?? 0))
  }
  return placesToName(places, places.length)
}

const METERS_PER_KM = 1000

/** Distance as the crow flies between two positions, in meters. */
export function distanceMeters(from: Position, to: Position): number {
  return distanceKm([from.longitude, from.latitude], [to.longitude, to.latitude]) * METERS_PER_KM
}

// Under a kilometer, to 10 m; then to 100 m up to 10 km; then to the kilometer.
const METERS_STEP = 10
const ONE_DECIMAL_UNDER_KM = 10

/** `meters` as read in `locale`: "350 m", "2.4 km", "38 km". */
export function formatDistance(meters: number, locale: string): string {
  if (meters < METERS_PER_KM) {
    const rounded = Math.round(meters / METERS_STEP) * METERS_STEP
    // Rounded up to 1 000 m, it reads better in kilometers.
    if (rounded < METERS_PER_KM) {
      return new Intl.NumberFormat(locale, { style: 'unit', unit: 'meter' }).format(rounded)
    }
  }
  const km = meters / METERS_PER_KM
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'kilometer',
    maximumFractionDigits: km < ONE_DECIMAL_UNDER_KM ? 1 : 0,
  }).format(km)
}
