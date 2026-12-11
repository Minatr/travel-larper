import type { Place, PlaceCategory, PlaceUpdate } from '../models/place.ts'

/** Longest name of a place, in characters: the API's limit. */
export const PLACE_NAME_MAX_LENGTH = 200

/** A point on the map, in degrees. */
export type Position = { longitude: number; latitude: number }

/** What is typed in the form of a new place, kept when going back to its position. */
export type DraftFields = { name: string; category: PlaceCategory | null; mustDo: boolean }

/**
 * A new place on its way: offered where the user right-clicked or long-pressed (`asking`, at `point` on the map, in
 * pixels), or waiting for a click on the map (`picking`, chosen from the search bar); then its pin dragged into place
 * (`position`), then named (`form`). A place being changed (`editing`, as it was) goes through the same two last steps,
 * starting with its form.
 */
export type PlaceDraft =
  | { step: 'asking'; position: Position; point: { x: number; y: number } }
  | { step: 'picking' }
  | { step: 'position'; position: Position; fields: DraftFields; editing?: Place }
  | { step: 'form'; position: Position; fields: DraftFields; editing?: Place }

/** A new place whose pin is on the map: being placed or named. */
export type PlacedDraft = Extract<PlaceDraft, { step: 'position' | 'form' }>

/** `draft` once its pin is on the map; null before (offered, waiting for a click) or without any. */
export function placedDraft(draft: PlaceDraft | null): PlacedDraft | null {
  return draft?.step === 'position' || draft?.step === 'form' ? draft : null
}

/** The form of a new place before anything is typed. */
export const EMPTY_FIELDS: DraftFields = { name: '', category: null, mustDo: false }

/** The form of `place`, as it is. */
export function fieldsOf(place: Place): DraftFields {
  return { name: place.name, category: place.category, mustDo: place.mustDo }
}

/**
 * What changed between `place` and its form and position: only those fields, for the API to change them alone (the
 * position as a pair, only if the pin moved). Empty when nothing changed.
 */
export function placeChanges(place: Place, fields: DraftFields, position: Position): PlaceUpdate {
  const changes: PlaceUpdate = {}
  const name = fields.name.trim()
  if (name !== place.name) {
    changes.name = name
  }
  if (fields.category !== null && fields.category !== place.category) {
    changes.category = fields.category
  }
  if (fields.mustDo !== place.mustDo) {
    changes.mustDo = fields.mustDo
  }
  if (position.latitude !== place.latitude || position.longitude !== place.longitude) {
    changes.latitude = position.latitude
    changes.longitude = position.longitude
  }
  return changes
}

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
