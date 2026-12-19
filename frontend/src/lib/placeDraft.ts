import type { Place, PlaceCategory, PlaceUpdate } from '../models/place.ts'
import type { KnownAddress } from '../services/placeFinder.ts'
import { distanceKm } from './geo.ts'
import { isWebLink, normalizedWebsite, parsePrice, priceText } from './placeDetails.ts'
import { searchable } from './placeSearch.ts'

/** Longest name of a place, in characters: the API's limit. */
export const PLACE_NAME_MAX_LENGTH = 200

/** A point on the map, in degrees. */
export type Position = { longitude: number; latitude: number }

/**
 * What is typed in the form of a place, kept when going back to its position. Its details as typed: the price as text
 * ("12,50") and its currency (empty: the country's), the website, the notes.
 */
export type DraftFields = {
  name: string
  category: PlaceCategory | null
  mustDo: boolean
  price: string
  currency: string
  website: string
  notes: string
}

/**
 * A new place on its way: offered where the user right-clicked or long-pressed (`asking`, at `point` on the map, in
 * pixels), or waiting for a click on the map (`picking`, chosen from the search bar); then its pin dragged into place
 * (`position`), then named (`form`). A place found by the search starts at its position, with the fields it was found
 * with (`found`: its name, its category guessed from OpenStreetMap when known). A place being changed (`editing`, as it
 * was) goes through the same two last steps, starting with its form.
 */
export type PlaceDraft =
  | { step: 'asking'; position: Position; point: { x: number; y: number } }
  | { step: 'picking' }
  | ({ step: 'position' } & PlacedFields)
  | ({ step: 'form' } & PlacedFields)

/** What a place has once its pin is on the map. */
type PlacedFields = {
  position: Position
  fields: DraftFields
  editing?: Place
  found?: DraftFields
  /** The OpenStreetMap object of a place found by the search, saved with it to read its hours. */
  osmRef?: string
}

/** A new place whose pin is on the map: being placed or named. */
export type PlacedDraft = Extract<PlaceDraft, { step: 'position' | 'form' }>

/** `draft` once its pin is on the map; null before (offered, waiting for a click) or without any. */
export function placedDraft(draft: PlaceDraft | null): PlacedDraft | null {
  return draft?.step === 'position' || draft?.step === 'form' ? draft : null
}

/** The form of a new place before anything is typed. */
export const EMPTY_FIELDS: DraftFields = {
  name: '',
  category: null,
  mustDo: false,
  price: '',
  currency: '',
  website: '',
  notes: '',
}

/** The form of `place`, as it is. */
export function fieldsOf(place: Place): DraftFields {
  return {
    name: place.name,
    category: place.category,
    mustDo: place.mustDo,
    price: place.priceCents === undefined ? '' : priceText(place.priceCents),
    currency: place.priceCurrency ?? '',
    website: place.website ?? '',
    notes: place.notes ?? '',
  }
}

/**
 * A detail typed so that it cannot be saved: a price that is not an amount, or has no currency; a website that is not
 * a web link.
 */
export function invalidDetail({ price, currency, website }: DraftFields): 'price' | 'website' | null {
  const cents = parsePrice(price)
  if (cents === null || (cents !== undefined && currency === '')) {
    return 'price'
  }
  const link = normalizedWebsite(website)
  return link !== '' && !isWebLink(link) ? 'website' : null
}

/**
 * The details of the form, as the API takes them: the price in cents with its currency, the website made a link, the
 * notes trimmed; empty when not given.
 */
export function detailsOf(fields: DraftFields) {
  const cents = parsePrice(fields.price)
  return {
    price: typeof cents === 'number' ? { priceCents: cents, priceCurrency: fields.currency } : null,
    website: normalizedWebsite(fields.website),
    notes: fields.notes.trim(),
  }
}

/**
 * What changed between `place` and its form and position: only those fields, for the API to change them alone. The
 * position as a pair, only if the pin moved, with the address found under it (`address`; empty, which clears it, when
 * none is known). Empty when nothing changed.
 */
export function placeChanges(
  place: Place,
  fields: DraftFields,
  position: Position,
  address: KnownAddress | null = null,
): PlaceUpdate {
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
    changes.address = address?.label ?? ''
    changes.city = address?.city ?? ''
  }
  return { ...changes, ...detailChanges(place, fields) }
}

// The details that changed: an empty currency without an amount, an empty website or empty notes clear them.
function detailChanges(place: Place, fields: DraftFields): PlaceUpdate {
  const { price, website, notes } = detailsOf(fields)
  const changes: PlaceUpdate = {}
  if (price === null && place.priceCents !== undefined) {
    changes.priceCurrency = ''
  } else if (price !== null && (price.priceCents !== place.priceCents || price.priceCurrency !== place.priceCurrency)) {
    Object.assign(changes, price)
  }
  if (website !== (place.website ?? '')) {
    changes.website = website
  }
  if (notes !== (place.notes ?? '')) {
    changes.notes = notes
  }
  return changes
}

/**
 * Whether closing `draft` would lose something typed: for a new place, a name, a category or its star, beyond what
 * the search found; for a place being changed, any change, its pin's included. A pin placed alone is quick to place
 * again.
 */
export function hasInput(draft: PlacedDraft): boolean {
  if (draft.editing !== undefined) {
    return Object.keys(placeChanges(draft.editing, draft.fields, draft.position)).length > 0
  }
  const { name, category, mustDo, price, website, notes } = draft.fields
  const start = draft.found ?? EMPTY_FIELDS
  // The currency alone is no input: it only goes with a price.
  return (
    name.trim() !== start.name.trim() ||
    category !== start.category ||
    mustDo !== start.mustDo ||
    [price, website, notes].some((text) => text.trim() !== '')
  )
}

/**
 * Two places this close with the same name are likely one, entered twice, even pinned roughly the second time: 1 km.
 * Places with other names are not, however close (a bar next to a club); a chain's two shops nearby only ask once.
 */
const DUPLICATE_DISTANCE_KM = 1

/**
 * A place of `places` that `name` at `position` seems to repeat: the same name, whatever the case, the accents and the
 * spaces, within 1 km. Not `exceptId`, the place being changed. Null when none.
 */
export function duplicateOf(
  places: readonly Place[],
  name: string,
  position: Position,
  exceptId: string | null,
): Place | null {
  const key = comparableName(name)
  return (
    places.find(
      (place) =>
        place.id !== exceptId &&
        comparableName(place.name) === key &&
        distanceKm([place.longitude, place.latitude], [position.longitude, position.latitude]) <= DUPLICATE_DISTANCE_KM,
    ) ?? null
  )
}

function comparableName(name: string): string {
  return searchable(name).replace(/\s+/g, ' ').trim()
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
