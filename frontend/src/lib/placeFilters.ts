import type { Place, PlaceCategory } from '../models/place.ts'
import { type Bounds, FULL_TURN_DEGREES } from './geo.ts'
import { shownCategory } from './placeCategories.ts'
import type { Position } from './placeDraft.ts'

/**
 * What the user filters the places of a country by: categories (one or another, none meaning all), only those to do
 * absolutely, the visited ones hidden, only those in the part of the map in sight (on a computer). All combined.
 */
export type PlaceFilters = {
  categories: readonly PlaceCategory[]
  mustDo: boolean
  hideVisited: boolean
  visibleOnly: boolean
}

/** No filter: every place shows. */
export const NO_FILTERS: PlaceFilters = { categories: [], mustDo: false, hideVisited: false, visibleOnly: false }

/** Whether any filter is on. */
export function filtersActive({ categories, mustDo, hideVisited, visibleOnly }: PlaceFilters): boolean {
  return categories.length > 0 || mustDo || hideVisited || visibleOnly
}

/**
 * Whether `place` passes the filters; the map's part in sight is `area`, west, south, east, north (null: unknown, or
 * the places are filtered for the pins, which the map itself crops).
 */
export function passesFilters(
  place: Place,
  { categories, mustDo, hideVisited, visibleOnly }: PlaceFilters,
  area: Bounds | null = null,
): boolean {
  return (
    (categories.length === 0 || categories.includes(shownCategory(place.category))) &&
    (!mustDo || place.mustDo) &&
    (!hideVisited || !place.visited) &&
    (!visibleOnly || area === null || isInside(place, area))
  )
}

/**
 * The places that pass the filters, in their order; the selected one (`selectedId`) always, filtered or not: one just
 * added, or opened from the search, stays on the map with its sheet. `area`: as for passesFilters.
 */
export function filterPlaces(
  places: readonly Place[],
  filters: PlaceFilters,
  selectedId: string | null,
  area: Bounds | null = null,
): Place[] {
  return places.filter((place) => place.id === selectedId || passesFilters(place, filters, area))
}

/**
 * Whether `position` lies in `area`. Its longitudes may run past 180° (a map seen across the antimeridian): the place's
 * is counted from the west edge, a full turn at most.
 */
export function isInside({ longitude, latitude }: Position, [west, south, east, north]: Bounds): boolean {
  const eastOfWest = (((longitude - west) % FULL_TURN_DEGREES) + FULL_TURN_DEGREES) % FULL_TURN_DEGREES
  return latitude >= south && latitude <= north && eastOfWest <= east - west
}

/** The filters with `category` ticked, or unticked when it was. */
export function toggleCategory(filters: PlaceFilters, category: PlaceCategory): PlaceFilters {
  const categories = filters.categories.includes(category)
    ? filters.categories.filter((each) => each !== category)
    : [...filters.categories, category]
  return { ...filters, categories }
}
