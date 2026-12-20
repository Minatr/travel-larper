import type { Place, PlaceCategory } from '../models/place.ts'
import { shownCategory } from './placeCategories.ts'

/**
 * What the user filters the places of a country by: categories (one or another, none meaning all), only those to do
 * absolutely, the visited ones hidden. All combined.
 */
export type PlaceFilters = {
  categories: readonly PlaceCategory[]
  mustDo: boolean
  hideVisited: boolean
}

/** No filter: every place shows. */
export const NO_FILTERS: PlaceFilters = { categories: [], mustDo: false, hideVisited: false }

/** Whether any filter is on. */
export function filtersActive({ categories, mustDo, hideVisited }: PlaceFilters): boolean {
  return categories.length > 0 || mustDo || hideVisited
}

/** Whether `place` passes the filters. */
export function passesFilters(place: Place, { categories, mustDo, hideVisited }: PlaceFilters): boolean {
  return (
    (categories.length === 0 || categories.includes(shownCategory(place.category))) &&
    (!mustDo || place.mustDo) &&
    (!hideVisited || !place.visited)
  )
}

/**
 * The places that pass the filters, in their order; the selected one (`selectedId`) always, filtered or not: one just
 * added, or opened from the search, stays on the map with its sheet.
 */
export function filterPlaces(places: readonly Place[], filters: PlaceFilters, selectedId: string | null): Place[] {
  return places.filter((place) => place.id === selectedId || passesFilters(place, filters))
}

/** The filters with `category` ticked, or unticked when it was. */
export function toggleCategory(filters: PlaceFilters, category: PlaceCategory): PlaceFilters {
  const categories = filters.categories.includes(category)
    ? filters.categories.filter((each) => each !== category)
    : [...filters.categories, category]
  return { ...filters, categories }
}
