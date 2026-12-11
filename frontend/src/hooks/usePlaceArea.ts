import type { MultiPolygon, Polygon } from 'geojson'
import { useEffect, useMemo, useState } from 'react'

import type { CountryMapData } from '../lib/countryMapData.ts'
import {
  countriesAround,
  type NeighborBorders,
  type PlaceArea,
  placeArea,
  type PlaceCountry,
} from '../lib/placeArea.ts'
import type { Position } from '../lib/placeDraft.ts'
import type { Countries } from '../models/country.ts'
import { fetchCountries, fetchCountryBorders, fetchCountryShape } from '../services/countries.ts'

// Each neighbor's borders downloaded once, for every map: France's neighbors are Spain's too. A failed download is
// tried again next time.
const bordersRequests = new Map<string, Promise<Polygon | MultiPolygon>>()

// The borders the map of `code` masks with (its shape where it has none, as for Russia), downloaded once.
function neighborBorders(code: string): Promise<Polygon | MultiPolygon> {
  let request = bordersRequests.get(code)
  if (request === undefined) {
    request = fetchCountryBorders(code)
      .then((borders) => borders ?? fetchCountryShape(code))
      .catch((error: unknown) => {
        bordersRequests.delete(code)
        throw error
      })
    bordersRequests.set(code, request)
  }
  return request
}

/**
 * Whether a place of the country `code` may go at `position` (see {@link placeArea}); null without a position, and
 * while the borders of the countries around a point outside the country's download. One that fails to download is
 * left out: its land then counts as sea.
 */
export function usePlaceArea(code: string, map: CountryMapData | null, position: Position | null): PlaceArea | null {
  const country = useMemo<PlaceCountry | null>(
    () =>
      map === null
        ? null
        : { code, borders: map.mask, frames: [map.bounds, ...map.insets.map((inset) => inset.bounds)] },
    [code, map],
  )
  const [result, setResult] = useState<{ position: Position; area: PlaceArea } | null>(null)

  useEffect(() => {
    if (country === null || position === null) {
      return
    }
    let current = true
    void areaOf(position, country).then((area) => {
      if (current) {
        setResult({ position, area })
      }
    })
    return () => {
      current = false
    }
  }, [country, position])

  return result !== null && result.position === position ? result.area : null
}

// Inside the country's borders, without downloading anything; else with the borders of the countries around.
async function areaOf(position: Position, country: PlaceCountry): Promise<PlaceArea> {
  // Without frames, only the borders can tell it is inside.
  const inBorders = placeArea(position, { ...country, frames: [] }, [])
  if (inBorders.kind === 'inside') {
    return inBorders
  }
  const countries = await fetchCountries().catch((error: unknown): Countries | null => {
    console.warn('countries failed to load for the place check', error)
    return null
  })
  const codes = countries === null ? [] : countriesAround(position, countries, country.code)
  const neighbors = await Promise.all(
    codes.map((code) =>
      neighborBorders(code).then(
        (borders): NeighborBorders | null => ({ code, borders }),
        (error: unknown) => {
          console.warn(`${code} borders failed to load for the place check`, error)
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
