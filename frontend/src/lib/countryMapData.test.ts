import type { Feature, MultiPolygon, Position } from 'geojson'
import { describe, expect, it } from 'vitest'

import countriesFile from '../../public/geo/countries.json'
import type { Countries, CountryMapFile } from '../models/country.ts'
import { hasMap } from './countryCode.ts'
import { mercatorCamera } from './mercatorCamera.ts'

// Checks every country's prepared map (`make geo`, build-country-maps.mjs), as a click on the globe loads it: a bad
// shape (or a missing one) shows here rather than as a map that fails.
const countries = countriesFile as Countries
// Read as text and parsed here, once per file: imported as JSON, Vite turned each of these files into a module first.
const mapFiles = import.meta.glob<string>('../../public/geo/maps/*.json', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const parsed = new Map<string, unknown>()
// The same object each time, as an import gives. A missing file gives undefined, like a missing key of the glob.
function read<T>(name: string): T {
  const path = `../../public/geo/maps/${name}.json`
  const text = mapFiles[path]
  if (text !== undefined && !parsed.has(path)) {
    parsed.set(path, JSON.parse(text))
  }
  return parsed.get(path) as T
}
const mapOf = (code: string) => read<CountryMapFile | undefined>(code)
const islandsOf = (code: string) => read<Feature<MultiPolygon> | undefined>(`${code}.islands`)?.geometry
const maskOf = (code: string) => read<Feature<MultiPolygon> | undefined>(`${code}.mask`)?.geometry
const openable = countries.features.filter((country) => hasMap(country.properties.code))

describe('every country of the globe', () => {
  it.each(openable.map((country) => [country.properties.code]))('opens %s', (code) => {
    const map = mapOf(code)

    expect(map, 'map file').toBeDefined()
    expect(islandsOf(code)?.coordinates.length, 'coastline file').toBeGreaterThan(0)
    expect(maskOf(code)?.coordinates.length, 'mask file').toBeGreaterThan(0)
    expect(map?.labelArea.coordinates.length).toBeGreaterThan(0)
    const camera = mercatorCamera(map?.bounds ?? [0, 0, 0, 0], 390, 844, 48)
    expect(Number.isFinite(camera.zoom)).toBe(true)
  })
})

describe('distant territories', () => {
  it('gives France its four insets, framed apart from the mainland', () => {
    const map = mapOf('FR')

    expect(map?.insets.map(({ id }) => id)).toEqual(['antilles', 'french-guiana', 'mayotte', 'reunion'])
    const [west, south] = map?.bounds ?? [0, 0]
    expect(west).toBeGreaterThan(-6)
    expect(south).toBeGreaterThan(40)
  })

  it('draws the insets but not the territories left out (Norway: Svalbard yes, Jan Mayen no)', () => {
    const longitudes = islandsOf('NO')?.coordinates.flatMap(([ring]) => ring.map(([longitude]) => longitude)) ?? []

    expect(mapOf('NO')?.insets.map(({ id }) => id)).toEqual(['svalbard'])
    // Jan Mayen is the only part of Norway west of the meridian.
    expect(Math.min(...longitudes)).toBeGreaterThan(0)
  })

  it('masks with the shape where the borders differ from the app (Russia: Crimea in it)', () => {
    // The mask's first polygon is the world, with each part of the country cut out of it (countryMask.ts).
    const [world] = maskOf('RU')?.coordinates ?? [[]]

    expect(world.length - 1).toBe(islandsOf('RU')?.coordinates.length)
  })

  it('dims the territories left out, which the borders still hold (Australia: Barrow Island)', () => {
    const [x, y] = [115.4, -20.78]
    const boxes = (maskOf('AU')?.coordinates ?? []).slice(1).filter((polygon) => polygon[0].length === 5)
    const holds = (ring: Position[]) => {
      const longitudes = ring.map(([longitude]) => longitude)
      const latitudes = ring.map(([, latitude]) => latitude)
      return (
        x > Math.min(...longitudes) &&
        x < Math.max(...longitudes) &&
        y > Math.min(...latitudes) &&
        y < Math.max(...latitudes)
      )
    }

    expect(boxes.some(([ring]) => holds(ring))).toBe(true)
  })

  it('cuts the enclaves out of the mask: the Vatican and San Marino out of Italy', () => {
    // After the world, one polygon per enclave, filled back in.
    expect((maskOf('IT')?.coordinates.length ?? 0) - 1).toBeGreaterThanOrEqual(2)
  })

  it('keeps Alaska in one inset, Aleutians past 180° included', () => {
    const longitudes = islandsOf('US')?.coordinates.flatMap(([ring]) => ring.map(([longitude]) => longitude)) ?? []

    expect(mapOf('US')?.insets.map(({ id }) => id)).toContain('alaska')
    expect(Math.max(...longitudes)).toBeGreaterThan(170)
  })
})
