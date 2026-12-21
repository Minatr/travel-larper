import { describe, expect, it } from 'vitest'

import { distanceMeters, formatDistance, sortPlaces } from './placeSort.ts'
import type { Place } from '../models/place.ts'

function place(name: string, fields: Partial<Place> = {}): Place {
  return {
    id: name,
    country: 'FR',
    name,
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

const names = (places: readonly Place[]) => places.map(({ name }) => name)

describe('sortPlaces', () => {
  const places = [
    place('orsay', { latitude: 48.86, longitude: 2.326 }),
    place('Été', { latitude: 43.3, longitude: 5.37, mustDo: true }),
    place('Arc', { latitude: 48.874, longitude: 2.295 }),
    place('louvre', { latitude: 48.861, longitude: 2.336 }),
  ]

  it('keeps the ones to do absolutely first, then the order they were added in, by default', () => {
    expect(names(sortPlaces(places, 'default', null, 'fr'))).toEqual(['Été', 'orsay', 'Arc', 'louvre'])
  })

  it('sorts by name, accents and case aside', () => {
    expect(names(sortPlaces(places, 'name', null, 'fr'))).toEqual(['Arc', 'Été', 'louvre', 'orsay'])
  })

  it('puts the nearest first', () => {
    const louvre = { latitude: 48.861, longitude: 2.336 }
    expect(names(sortPlaces(places, 'nearPoint', louvre, 'fr'))).toEqual(['louvre', 'orsay', 'Arc', 'Été'])
  })

  it('keeps the default order while the point is unknown', () => {
    expect(names(sortPlaces(places, 'nearMe', null, 'fr'))).toEqual(['Été', 'orsay', 'Arc', 'louvre'])
  })
})

describe('distanceMeters', () => {
  it('measures as the crow flies', () => {
    const paris = { latitude: 48.8566, longitude: 2.3522 }
    const lyon = { latitude: 45.764, longitude: 4.8357 }
    expect(distanceMeters(paris, lyon)).toBeCloseTo(392_000, -4)
  })
})

describe('formatDistance', () => {
  it.each([
    [347, '350 m'],
    [996, '1 km'],
    [2_449, '2.4 km'],
    [38_400, '38 km'],
  ])('reads %d m as %s', (meters, text) => {
    expect(formatDistance(meters, 'en')).toBe(text)
  })
})
