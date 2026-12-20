import type { Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'

import type { FoundPlace, Place } from '../models/place.ts'
import { sortFoundPlaces } from './foundPlaces.ts'

// A country from 0 to 10 degrees.
const BORDERS: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ],
  ],
}

function found(name: string, longitude: number, latitude: number, country = 'AA'): FoundPlace {
  return { name, longitude, latitude, country }
}

const SAVED: Place = {
  id: 'p1',
  country: 'AA',
  name: 'Musée du Louvre',
  category: 'visit',
  mustDo: false,
  visited: false,
  paymentMethods: [],
  longitude: 5,
  latitude: 5,
  createdAt: '',
  updatedAt: '',
}

describe('sortFoundPlaces', () => {
  it('splits the places in the country from the others, whatever their code says', () => {
    const territory = found('Pointe-à-Pitre', 2, 2, 'GP')
    const neighbor = found('Genève', 12, 5, 'AA')

    expect(sortFoundPlaces([territory, neighbor], BORDERS, [])).toEqual({ here: [territory], abroad: [neighbor] })
  })

  it('leaves out a place already saved, but not another one next to it', () => {
    const again = found('musee du louvre', 5.001, 5)
    const other = found('Le Baron', 5.001, 5)

    expect(sortFoundPlaces([again, other], BORDERS, [SAVED]).here).toEqual([other])
  })
})
