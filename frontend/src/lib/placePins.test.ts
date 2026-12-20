import { describe, expect, it } from 'vitest'

import type { Place } from '../models/place.ts'
import { PLACE_ZOOM, pinClickZoom, pinFeatures, pinImageName, pinLookOf } from './placePins.ts'

function place(fields: Partial<Place>): Place {
  return {
    id: 'a1',
    country: 'FR',
    name: 'Louvre',
    category: 'visit',
    latitude: 48.86,
    longitude: 2.34,
    mustDo: false,
    visited: false,
    paymentMethods: [],
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...fields,
  }
}

describe('pinImageName and pinLookOf', () => {
  it('name a look and read it back', () => {
    const look = { category: 'food' as const, mustDo: true, visited: false, selected: false }

    expect(pinImageName(look)).toBe('pin-food-10')
    expect(pinLookOf('pin-food-10')).toEqual(look)
    expect(pinImageName({ ...look, selected: true })).toBe('pin-food-10-selected')
    expect(pinLookOf('pin-food-10-selected')).toEqual({ ...look, selected: true })
  })

  it.each(['pin-unknown-00', 'pin-food-2', 'road-pin', 'pin-food-00x', 'pin-food-00-sel'])(
    'ignore the image %s',
    (name) => {
      expect(pinLookOf(name)).toBeNull()
    },
  )
})

describe('pinFeatures', () => {
  it('places each pin, the southern ones drawn last', () => {
    const features = pinFeatures([
      place({ id: 'north', latitude: 50 }),
      place({ id: 'south', latitude: 43, category: 'nightlife', mustDo: true, visited: true }),
    ]).features

    expect(features.map(({ geometry }) => geometry.coordinates)).toEqual([
      [2.34, 50],
      [2.34, 43],
    ])
    expect(features.map(({ properties }) => properties.image)).toEqual(['pin-visit-00', 'pin-nightlife-11'])
    expect(features[1].properties.order).toBeGreaterThan(features[0].properties.order)
  })

  it('draws a category this version does not know as "other"', () => {
    const [feature] = pinFeatures([place({ category: 'spa' as Place['category'] })]).features

    expect(feature.properties.image).toBe('pin-other-00')
  })
})

describe('pinClickZoom', () => {
  it.each([
    ['comes close on a first click', 8, false, PLACE_ZOOM],
    ['never zooms out on a first click', 17, false, 17],
    ['goes closest when the same pin is clicked again', PLACE_ZOOM, true, 19],
    ['goes back once at the closest', 19, true, PLACE_ZOOM],
    ['comes close first when zoomed out since', 9, true, PLACE_ZOOM],
  ])('%s', (_, current, again, zoom) => {
    expect(pinClickZoom(current, again, 19)).toBe(zoom)
  })
})
