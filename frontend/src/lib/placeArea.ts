import type { MultiPolygon, Polygon, Position as GeoPosition } from 'geojson'

import type { Countries } from '../models/country.ts'
import { type Bounds, boxOf, FULL_TURN_DEGREES, polygonsOf } from './geo.ts'
import type { Position } from './placeDraft.ts'

/**
 * Whether a place may go where its pin is: in its country, its territorial waters included, or at sea within the
 * country's map or one of its insets (`inside`); on another country's land or waters (`otherCountry`); or at sea
 * further out (`tooFar`).
 */
export type PlaceArea = { kind: 'inside' } | { kind: 'otherCountry'; code: string } | { kind: 'tooFar' }

/** The country a place is added to: its code, its borders (the map's mask) and the frames of its map and insets. */
export type PlaceCountry = { code: string; borders: Polygon | MultiPolygon; frames: readonly Bounds[] }

/** A country near the pin, with its precise borders, as the map's mask would have them. */
export type NeighborBorders = { code: string; borders: Polygon | MultiPolygon }

/**
 * How far past the globe's coarse shape of a country its real borders may go, in degrees (about 50 km): Geneva lies
 * outside Switzerland's.
 */
const COARSE_MARGIN_DEGREES = 0.5

/**
 * The countries other than `exceptCode` whose borders may hold `position`: those with a part of their coarse shape
 * whose box, widened by 0.5°, does. Part by part: the whole of France, from Guiana to Réunion, spans half the world.
 * Their precise borders then tell ({@link placeArea}).
 */
export function countriesAround(position: Position, countries: Countries, exceptCode: string): string[] {
  return countries.features
    .filter(
      ({ properties, geometry }) =>
        properties.code !== exceptCode && boxesOf(geometry).some((box) => inFrame(position, widened(box))),
    )
    .map(({ properties }) => properties.code)
}

/**
 * Where `position` lies for a place of `country`, given the precise borders of the countries around it. Linear in the
 * number of their points, some tens of thousands at most.
 */
export function placeArea(position: Position, country: PlaceCountry, neighbors: readonly NeighborBorders[]): PlaceArea {
  if (inBorders(position, country.borders)) {
    return { kind: 'inside' }
  }
  const other = neighbors.find((neighbor) => neighbor.code !== country.code && inBorders(position, neighbor.borders))
  if (other !== undefined) {
    return { kind: 'otherCountry', code: other.code }
  }
  return country.frames.some((frame) => inFrame(position, frame)) ? { kind: 'inside' } : { kind: 'tooFar' }
}

/**
 * The country cut out of its mask (outsideMask): each hole of the world, with the enclaves and the areas left
 * out as its own holes. A point is in it where the mask leaves the map uncovered.
 */
export function countryOfMask(mask: MultiPolygon): MultiPolygon {
  const [world = [], ...covered] = mask.coordinates
  const [, ...outerRings] = world
  const holes = covered.flatMap(([ring]) => (ring === undefined ? [] : [ring]))
  return { type: 'MultiPolygon', coordinates: outerRings.map((ring) => [ring, ...holes]) }
}

// Computed once per shape: the countries are tested at each move of the pin.
const boxes = new WeakMap<Polygon | MultiPolygon, Bounds[]>()

function boxesOf(shape: Polygon | MultiPolygon): Bounds[] {
  let shapeBoxes = boxes.get(shape)
  if (shapeBoxes === undefined) {
    shapeBoxes = polygonsOf(shape).map(([outer]) => boxOf(outer ?? []))
    boxes.set(shape, shapeBoxes)
  }
  return shapeBoxes
}

function widened([west, south, east, north]: Bounds): Bounds {
  const margin = COARSE_MARGIN_DEGREES
  return [west - margin, south - margin, east + margin, north + margin]
}

// The longitudes standing for `position`: a shape or a frame across the antimeridian goes past 180 (Russia: to 190).
function longitudesOf({ longitude }: Position): number[] {
  return [longitude, longitude + FULL_TURN_DEGREES, longitude - FULL_TURN_DEGREES]
}

function inFrame(position: Position, [west, south, east, north]: Bounds): boolean {
  return (
    position.latitude >= south &&
    position.latitude <= north &&
    longitudesOf(position).some((longitude) => longitude >= west && longitude <= east)
  )
}

/**
 * Whether `position` lies within `shape`: in one of its polygons' outer ring and in none of its holes (an enclave,
 * like the Vatican in Italy).
 */
export function inBorders(position: Position, shape: Polygon | MultiPolygon): boolean {
  return longitudesOf(position).some((longitude) =>
    polygonsOf(shape).some(
      ([outer, ...holes]) =>
        outer !== undefined &&
        inRing(longitude, position.latitude, outer) &&
        !holes.some((hole) => inRing(longitude, position.latitude, hole)),
    ),
  )
}

// Ray casting: a ray from the point crosses the ring's edges an odd number of times when the point is inside.
function inRing(longitude: number, latitude: number, ring: GeoPosition[]): boolean {
  let inside = false
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x1 = 0, y1 = 0] = ring[index] ?? []
    const [x2 = 0, y2 = 0] = ring[previous] ?? []
    if (y1 > latitude !== y2 > latitude && longitude < ((x2 - x1) * (latitude - y1)) / (y2 - y1) + x1) {
      inside = !inside
    }
  }
  return inside
}
