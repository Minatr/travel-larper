import type { MultiPolygon, Polygon, Position } from 'geojson'

/**
 * The profile's flat world map, drawn in SVG from the globe's shapes: Natural Earth projection (the one of the d3
 * library, its polynomial written out), cut below 60° south, where only Antarctica lies.
 */

/** Width of the map in SVG units; its height follows the projection. */
export const WORLD_MAP_WIDTH = 1000
/** Southernmost latitude drawn. */
const SOUTH_LIMIT = -60
/** Northernmost latitude of the land (Greenland's tip). */
const NORTH_LIMIT = 84
/** A tenth of a unit: finer than a pixel at the map's size, and short paths. */
const PRECISION = 10

/** Colors of the map, raw: an SVG on paper, out of the shadcn/ui variables (CLAUDE.md, art direction). */
export const WORLD_MAP_COLORS = {
  sea: '#0a1a33',
  land: '#26354f',
  visited: '#4a7bb8',
} as const

// Natural Earth projection of a point, in radians: x within ±2.73, y within ±1.42.
function naturalEarth(longitude: number, latitude: number): [number, number] {
  const lambda = (longitude * Math.PI) / 180
  const phi = (latitude * Math.PI) / 180
  const phi2 = phi * phi
  const phi4 = phi2 * phi2
  return [
    lambda * (0.8707 - 0.131979 * phi2 + phi4 * (-0.013791 + phi4 * (0.003971 * phi2 - 0.001529 * phi4))),
    phi * (1.007226 + phi2 * (0.015085 + phi4 * (-0.044475 + 0.028874 * phi2 - 0.005916 * phi4))),
  ]
}

const [EAST] = naturalEarth(180, 0)
const [, TOP] = naturalEarth(0, NORTH_LIMIT)
const [, BOTTOM] = naturalEarth(0, SOUTH_LIMIT)
const SCALE = WORLD_MAP_WIDTH / (2 * EAST)

/** Height of the map in SVG units, for its viewBox. */
export const WORLD_MAP_HEIGHT = Math.round((TOP - BOTTOM) * SCALE * PRECISION) / PRECISION

/** Where the point [longitude, latitude] lies on the map, in SVG units from its top left corner. */
export function projectPoint([longitude, latitude]: Position): [number, number] {
  const [x, y] = naturalEarth(longitude, Math.max(latitude, SOUTH_LIMIT))
  const round = (value: number) => Math.round(value * PRECISION) / PRECISION
  return [round((x + EAST) * SCALE), round((TOP - y) * SCALE)]
}

/** The SVG path of a country's shape; empty for one entirely below 60° south (Antarctica). */
export function countryPath(geometry: Polygon | MultiPolygon): string {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  return polygons
    .flat()
    .filter((ring) => ring.some(([, latitude]) => latitude > SOUTH_LIMIT))
    .map((ring) => `M${ring.map((point) => projectPoint(point).join(' ')).join('L')}Z`)
    .join('')
}
