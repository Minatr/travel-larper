import type { Place, PlaceCategory } from '../models/place.ts'

/**
 * The categories of places, in the order they are offered, with the color of their pins and dots. The list grows over
 * time: a category can be added here (and in the API), never renamed or removed without moving its places first. No
 * color is the ink's orange nor the selection's turquoise (CLAUDE.md, Direction artistique).
 */
export const PLACE_CATEGORIES: readonly { key: PlaceCategory; color: string }[] = [
  { key: 'visit', color: '#f2c94c' },
  { key: 'nature', color: '#5cc46a' },
  { key: 'food', color: '#e5484d' },
  { key: 'nightlife', color: '#c084fc' },
  { key: 'shopping', color: '#f9a8d4' },
  { key: 'lodging', color: '#60a5fa' },
  { key: 'other', color: '#cbd5e1' },
]

/** Color of the icons drawn on a category's color: dark, readable on all of them. */
export const PLACE_ICON_COLOR = '#17191e'

const FALLBACK: PlaceCategory = 'other'

/**
 * The category to show for `category`: a value this version does not know yet (added to the API later) shows as
 * "other", as the contract asks.
 */
export function shownCategory(category: string): PlaceCategory {
  return PLACE_CATEGORIES.some(({ key }) => key === category) ? (category as PlaceCategory) : FALLBACK
}

/** Color of the category `category`, "other"'s when unknown. */
export function categoryColor(category: string): string {
  const shown = shownCategory(category)
  return PLACE_CATEGORIES.find(({ key }) => key === shown)?.color ?? PLACE_CATEGORIES[PLACE_CATEGORIES.length - 1].color
}

/** The categories used by `places`, in the list's order. */
export function usedCategories(places: readonly Place[]): PlaceCategory[] {
  const used = new Set(places.map(({ category }) => shownCategory(category)))
  return PLACE_CATEGORIES.map(({ key }) => key).filter((key) => used.has(key))
}

/** The places to name in a short summary: the ones to do absolutely first, then the others, in their order. */
export function placesToName(places: readonly Place[], count: number): Place[] {
  return [...places.filter((place) => place.mustDo), ...places.filter((place) => !place.mustDo)].slice(0, count)
}
