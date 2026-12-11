import type { MultiPolygon, Polygon } from 'geojson'

import type { FoundPlace, Place } from '../models/place.ts'
import { inBorders } from './placeArea.ts'
import { duplicateOf } from './placeDraft.ts'

/** Fewest letters searched online: fewer match too much (the API's limit too). */
export const MIN_ONLINE_QUERY_LENGTH = 3

/** The places found online, split for the search bar: in the map's country, and elsewhere. */
export type SortedFoundPlaces = { here: FoundPlace[]; abroad: FoundPlace[] }

/**
 * Splits `found` between the places within `borders` (the map's country, distant territories and territorial waters
 * included: OpenStreetMap's code says GP for Guadeloupe, the borders say France) and the others. A place of `saved`
 * that one seems to repeat (TL-33's duplicates: same name within 1 km) is not offered again.
 */
export function sortFoundPlaces(
  found: readonly FoundPlace[],
  borders: Polygon | MultiPolygon,
  saved: readonly Place[],
): SortedFoundPlaces {
  const here: FoundPlace[] = []
  const abroad: FoundPlace[] = []
  for (const place of found) {
    if (!inBorders(place, borders)) {
      abroad.push(place)
    } else if (duplicateOf(saved, place.name, place, null) === null) {
      here.push(place)
    }
  }
  return { here, abroad }
}
