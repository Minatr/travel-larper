import type { Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'

import type { Countries } from '../models/country.ts'
import { outsideMask } from './countryMask.ts'
import { countriesAround, countryOfMask, type NeighborBorders, type PlaceCountry, placeArea } from './placeArea.ts'

function square(west: number, south: number, east: number, north: number): Polygon {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ],
  }
}

// A country from 0 to 10, with a hole from 4 to 5 for an enclave; its map frames -2 to 12, an inset further south.
const HOLED = square(0, 0, 10, 10)
HOLED.coordinates.push(square(4, 4, 5, 5).coordinates[0] ?? [])
const COUNTRY: PlaceCountry = {
  code: 'AA',
  borders: HOLED,
  frames: [
    [-2, -2, 12, 12],
    [20, -4, 22, -2],
  ],
}

const NEIGHBORS: NeighborBorders[] = [
  { code: 'BB', borders: square(10.5, 0, 30, 10) },
  { code: 'VA', borders: square(4, 4, 5, 5) },
]

describe('placeArea', () => {
  it.each([
    ['in the country', 5, 2, { kind: 'inside' }],
    ['on another country', 15, 5, { kind: 'otherCountry', code: 'BB' }],
    ['in an enclave', 4.5, 4.5, { kind: 'otherCountry', code: 'VA' }],
    ['at sea within the map', -1.5, 5, { kind: 'inside' }],
    ['at sea within an inset', 21, -3, { kind: 'inside' }],
    ['at sea further out', -5, 5, { kind: 'tooFar' }],
  ])('%s', (_, longitude, latitude, expected) => {
    expect(placeArea({ longitude, latitude }, COUNTRY, NEIGHBORS)).toEqual(expected)
  })

  it('takes a point outside the borders for the sea without the borders around it', () => {
    expect(placeArea({ longitude: 11, latitude: 5 }, COUNTRY, [])).toEqual({ kind: 'inside' })
  })

  it('finds a point across the antimeridian, in shapes and frames past 180', () => {
    const russia: PlaceCountry = { code: 'RU', borders: square(170, 60, 190, 70), frames: [[27, 40, 190, 80]] }

    expect(placeArea({ longitude: -175, latitude: 65 }, russia, [])).toEqual({ kind: 'inside' })
    expect(placeArea({ longitude: -172, latitude: 50 }, russia, [])).toEqual({ kind: 'inside' })
  })
})

describe('countriesAround', () => {
  const countries: Countries = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { code: 'AA', colorGroup: 1 }, geometry: square(0, 0, 10, 10) },
      // Coarse, it stops short of the point: its borders may still reach it.
      { type: 'Feature', properties: { code: 'BB', colorGroup: 2 }, geometry: square(10.7, 0, 30, 10) },
      { type: 'Feature', properties: { code: 'CC', colorGroup: 3 }, geometry: square(40, 0, 50, 10) },
    ],
  }

  it('lists the other countries whose borders may hold the point', () => {
    expect(countriesAround({ longitude: 10.4, latitude: 5 }, countries, 'AA')).toEqual(['BB'])
  })
})

describe('countryOfMask', () => {
  // From 0 to 10, with an enclave from 4 to 5, and a territory left out of the map from 8 to 9.
  const country = countryOfMask(
    outsideMask(
      {
        type: 'Polygon',
        coordinates: [square(0, 0, 10, 10).coordinates[0] ?? [], square(4, 4, 5, 5).coordinates[0] ?? []],
      },
      [[8, 8, 9, 9]],
    ),
  )
  const where = (longitude: number, latitude: number) =>
    placeArea({ longitude, latitude }, { code: 'AA', borders: country, frames: [] }, []).kind

  it('gives back the country from its mask', () => {
    expect(where(2, 2)).toBe('inside')
    expect(where(20, 2)).toBe('tooFar')
  })

  it('leaves out its enclaves and the territories left out of its map, dimmed by the mask', () => {
    expect(where(4.5, 4.5)).toBe('tooFar')
    expect(where(8.5, 8.5)).toBe('tooFar')
  })
})
