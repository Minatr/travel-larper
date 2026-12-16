import type { MultiPolygon, Polygon } from 'geojson'
import { useEffect, useMemo, useState } from 'react'

import { hasMap } from '../lib/countryCode.ts'
import type { CountryMap } from '../lib/countryMap.ts'
import type { Bounds } from '../lib/geo.ts'
import {
  countriesAround,
  countryOfMask,
  inBorders,
  type NeighborBorders,
  type PlaceArea,
  placeArea,
  type PlaceCountry,
} from '../lib/placeArea.ts'
import type { Position } from '../lib/placeDraft.ts'
import type { Countries } from '../models/country.ts'
import { fetchCountries, fetchCountryMask } from '../services/countries.ts'

// Each country's borders downloaded once, for every map: France's neighbors are Spain's too. A failed download is tried
// again next time.
const bordersRequests = new Map<string, Promise<Polygon | MultiPolygon>>()

/** Borders of a country whose download failed: only the frames of its map then tell. */
const NO_BORDERS: MultiPolygon = { type: 'MultiPolygon', coordinates: [] }

// The borders of `code` as its map's mask has them, downloaded once; for a country without a map, its globe shape.
function countryBorders(code: string): Promise<Polygon | MultiPolygon> {
  let request = bordersRequests.get(code)
  if (request === undefined) {
    request = fetchCountryMask(code)
      .then((mask) => (mask === null ? globeShape(code) : countryOfMask(mask)))
      .catch((error: unknown) => {
        bordersRequests.delete(code)
        throw error
      })
    bordersRequests.set(code, request)
  }
  return request
}

async function globeShape(code: string): Promise<Polygon | MultiPolygon> {
  const country = (await fetchCountries()).features.find(({ properties }) => properties.code === code)
  if (country === undefined) {
    throw new Error(`${code} is not on the globe`)
  }
  return country.geometry
}

/**
 * The country with a map whose borders hold `position`, other than `except`: the country of a place found abroad,
 * whatever OpenStreetMap's code (GP for Guadeloupe, which belongs to France's map). Null at sea, or where no country
 * has a map; a country whose borders fail to download is skipped.
 */
export async function countryAt(position: Position, except: string): Promise<string | null> {
  const countries = await fetchCountries().catch((error: unknown): Countries | null => {
    console.warn('countries failed to load to find a country', error)
    return null
  })
  for (const code of countries === null ? [] : countriesAround(position, countries, except)) {
    const borders = hasMap(code) ? await countryBorders(code).catch(() => null) : null
    if (borders !== null && inBorders(position, borders)) {
      return code
    }
  }
  return null
}

/**
 * The borders of the country `code`, as its map's mask has them (see {@link countryBorders}): null while they download,
 * and without a code (nothing to search for). Its globe shape when they fail to.
 */
export function useCountryBorders(code: string | null): Polygon | MultiPolygon | null {
  const [result, setResult] = useState<{ code: string; borders: Polygon | MultiPolygon } | null>(null)

  useEffect(() => {
    if (code === null) {
      return
    }
    let current = true
    void countryBorders(code)
      .catch((error: unknown) => {
        console.warn(`${code} borders failed to load, the globe's shape is used`, error)
        return globeShape(code)
      })
      .then(
        (borders) => {
          if (current) {
            setResult({ code, borders })
          }
        },
        (error: unknown) => console.warn(`${code} shape failed to load`, error),
      )
    return () => {
      current = false
    }
  }, [code])

  return result !== null && result.code === code ? result.borders : null
}

/**
 * Whether a place of the country `code` may go at `position` (see {@link placeArea}); null without a position, and
 * while the borders it needs download: the country's, then those of the countries around a point outside it. One that
 * fails to download is left out: its land then counts as sea.
 */
export function usePlaceArea(code: string, map: CountryMap | null, position: Position | null): PlaceArea | null {
  const frames = useMemo<Bounds[] | null>(
    () => (map === null ? null : [map.bounds, ...map.insets.map((inset) => inset.bounds)]),
    [map],
  )
  const [result, setResult] = useState<{ position: Position; area: PlaceArea } | null>(null)

  useEffect(() => {
    if (frames === null || position === null) {
      return
    }
    let current = true
    void areaOf(position, code, frames).then((area) => {
      if (current) {
        setResult({ position, area })
      }
    })
    return () => {
      current = false
    }
  }, [code, frames, position])

  return result !== null && result.position === position ? result.area : null
}

// Inside the country's borders; else with the borders of the countries around.
async function areaOf(position: Position, code: string, frames: Bounds[]): Promise<PlaceArea> {
  const borders = await countryBorders(code).catch((error: unknown) => {
    console.warn(`${code} borders failed to load for the place check`, error)
    return NO_BORDERS
  })
  const country: PlaceCountry = { code, borders, frames }
  // Without frames, only the borders can tell it is inside.
  const withinBorders = placeArea(position, { ...country, frames: [] }, [])
  if (withinBorders.kind === 'inside') {
    return withinBorders
  }
  const countries = await fetchCountries().catch((error: unknown): Countries | null => {
    console.warn('countries failed to load for the place check', error)
    return null
  })
  const codes = countries === null ? [] : countriesAround(position, countries, code)
  const neighbors = await Promise.all(
    codes.map((neighbor) =>
      countryBorders(neighbor).then(
        (borders): NeighborBorders | null => ({ code: neighbor, borders }),
        (error: unknown) => {
          console.warn(`${neighbor} borders failed to load for the place check`, error)
          return null
        },
      ),
    ),
  )
  return placeArea(
    position,
    country,
    neighbors.filter((neighbor) => neighbor !== null),
  )
}
