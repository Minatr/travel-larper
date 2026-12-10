import type { PlaceCategory } from '../models/place.ts'

/** Longest name of a place, in characters: the API's limit. */
export const PLACE_NAME_MAX_LENGTH = 200

/** A point on the map, in degrees. */
export type Position = { longitude: number; latitude: number }

/** What is typed in the form of a new place, kept when going back to its position. */
export type DraftFields = { name: string; category: PlaceCategory | null; mustDo: boolean }

/**
 * A new place on its way: offered where the user right-clicked or long-pressed (`asking`, at `point` on the map, in
 * pixels), then its pin dragged into place (`position`), then named (`form`).
 */
export type PlaceDraft =
  | { step: 'asking'; position: Position; point: { x: number; y: number } }
  | { step: 'position'; position: Position; fields: DraftFields }
  | { step: 'form'; position: Position; fields: DraftFields }

/** The form of a new place before anything is typed. */
export const EMPTY_FIELDS: DraftFields = { name: '', category: null, mustDo: false }

/** What the form still needs before the place can be added; null once complete. */
export function missingFields({ name, category }: DraftFields): 'both' | 'name' | 'category' | null {
  const noName = name.trim() === ''
  if (noName && category === null) {
    return 'both'
  }
  if (noName) {
    return 'name'
  }
  return category === null ? 'category' : null
}

/** Decimals of the coordinates printed on the offer to add a place: 4, about 10 m. */
const COORDINATE_DECIMALS = 4

/** `degrees` without its sign, with 4 decimals in the `locale`'s way: "48,8606" in French. */
export function formatDegrees(degrees: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: COORDINATE_DECIMALS,
    maximumFractionDigits: COORDINATE_DECIMALS,
  }).format(Math.abs(degrees))
}
