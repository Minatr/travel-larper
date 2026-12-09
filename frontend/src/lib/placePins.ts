import type { FeatureCollection, Point } from 'geojson'

import type { Place, PlaceCategory } from '../models/place.ts'
import { shownCategory } from './placeCategories.ts'

/**
 * What a pin needs to be drawn, kept on its feature of the map's source: its place, its image, and its drawing order
 * (the southern pins over the northern ones, so that a pin never hides the one in front of it).
 */
export type PinProperties = { id: string; image: string; order: number }

/** Prefix of the pins' images in the map's style: one image per look (category, star, visited). */
export const PIN_IMAGE_PREFIX = 'pin'

/** The look of a pin, which its image draws. */
export type PinLook = { category: PlaceCategory; mustDo: boolean; visited: boolean }

/** Name of the image of a pin's look, e.g. "pin-food-10" for a restaurant to do absolutely, not visited yet. */
export function pinImageName({ category, mustDo, visited }: PinLook): string {
  return `${PIN_IMAGE_PREFIX}-${category}-${mustDo ? 1 : 0}${visited ? 1 : 0}`
}

/** The look named `name` (pinImageName), or null for another image. */
export function pinLookOf(name: string): PinLook | null {
  const match = new RegExp(`^${PIN_IMAGE_PREFIX}-([a-z]+)-([01])([01])$`).exec(name)
  if (match === null) {
    return null
  }
  const [, category, mustDo, visited] = match
  if (shownCategory(category) !== category) {
    return null
  }
  return { category: category as PlaceCategory, mustDo: mustDo === '1', visited: visited === '1' }
}

/** The places as the map's pins: one point each, with the image of its look. */
export function pinFeatures(places: readonly Place[]): FeatureCollection<Point, PinProperties> {
  return {
    type: 'FeatureCollection',
    features: places.map((place) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [place.longitude, place.latitude] },
      properties: {
        id: place.id,
        image: pinImageName({
          category: shownCategory(place.category),
          mustDo: place.mustDo,
          visited: place.visited,
        }),
        order: -place.latitude,
      },
    })),
  }
}
