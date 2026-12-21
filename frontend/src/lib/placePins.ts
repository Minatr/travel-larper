import type { FeatureCollection, Point } from 'geojson'

import type { Place, PlaceCategory } from '../models/place.ts'
import { shownCategory } from './placeCategories.ts'

/**
 * What a pin needs to be drawn, kept on its feature of the map's source: its place, its image, and its drawing order
 * (the southern pins over the northern ones, so that a pin never hides the one in front of it).
 */
export type PinProperties = { id: string; image: string; order: number }

/** Zoom a place is shown at, when chosen or being placed: its neighborhood, the streets around readable. */
export const PLACE_ZOOM = 15

/** Zoom to show a place the list is sorted around at: the place, and its town and surroundings, some 20 km around. */
export const AROUND_ZOOM = 11

/** Zooms closer than this apart count as the same, in levels: an animation rarely ends exactly on its target. */
const SAME_ZOOM_LEVELS = 0.05

/**
 * Zoom to show a clicked pin at, from the `current` one. A first click comes to `PLACE_ZOOM` (never zooming out);
 * clicking the same pin again (`again`) goes closest, to `maxZoom`, and once there back to `PLACE_ZOOM`.
 */
export function pinClickZoom(current: number, again: boolean, maxZoom: number): number {
  if (!again || current < PLACE_ZOOM - SAME_ZOOM_LEVELS) {
    return Math.max(current, PLACE_ZOOM)
  }
  return current < maxZoom - SAME_ZOOM_LEVELS ? maxZoom : PLACE_ZOOM
}

/** Prefix of the pins' images in the map's style: one image per look (category, star, visited, selected). */
export const PIN_IMAGE_PREFIX = 'pin'
const SELECTED_SUFFIX = 'selected'

/** The look of a pin, which its image draws. */
export type PinLook = { category: PlaceCategory; mustDo: boolean; visited: boolean; selected: boolean }

/**
 * Name of the image of a pin's look, e.g. "pin-food-10" for a restaurant to do absolutely, not visited yet, and
 * "pin-food-10-selected" once selected.
 */
export function pinImageName({ category, mustDo, visited, selected }: PinLook): string {
  const name = `${PIN_IMAGE_PREFIX}-${category}-${mustDo ? 1 : 0}${visited ? 1 : 0}`
  return selected ? `${name}-${SELECTED_SUFFIX}` : name
}

/** The look named `name` (pinImageName), or null for another image. */
export function pinLookOf(name: string): PinLook | null {
  const match = new RegExp(`^${PIN_IMAGE_PREFIX}-([a-z]+)-([01])([01])(-${SELECTED_SUFFIX})?$`).exec(name)
  if (match === null) {
    return null
  }
  const [, category, mustDo, visited, selected] = match
  if (shownCategory(category) !== category) {
    return null
  }
  return {
    category: category as PlaceCategory,
    mustDo: mustDo === '1',
    visited: visited === '1',
    selected: selected !== undefined,
  }
}

/** The places as the map's pins: one point each, with the image of its look (`selected`: the selection's). */
export function pinFeatures(places: readonly Place[], selected = false): FeatureCollection<Point, PinProperties> {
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
          selected,
        }),
        order: -place.latitude,
      },
    })),
  }
}
