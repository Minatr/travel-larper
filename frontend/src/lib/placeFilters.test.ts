import { describe, expect, it } from 'vitest'

import type { Place } from '../models/place.ts'
import { filterPlaces, filtersActive, isInside, NO_FILTERS, passesFilters, toggleCategory } from './placeFilters.ts'

function place(id: string, change: Partial<Place> = {}): Place {
  return {
    id,
    country: 'FR',
    name: id,
    category: 'visit',
    latitude: 48.86,
    longitude: 2.34,
    mustDo: false,
    visited: false,
    paymentMethods: [],
    createdAt: '',
    updatedAt: '',
    ...change,
  }
}

const louvre = place('louvre', { mustDo: true })
const orsay = place('orsay', { visited: true })
const septime = place('septime', { category: 'food' })
const bar = place('bar', { category: 'nightlife', mustDo: true })
// A category this version does not know: filtered as "other".
const future = place('future', { category: 'spa' as Place['category'] })
const places = [louvre, orsay, septime, bar, future]

describe('passesFilters and filterPlaces', () => {
  it('keeps every place without a filter', () => {
    expect(filterPlaces(places, NO_FILTERS, null)).toEqual(places)
    expect(filtersActive(NO_FILTERS)).toBe(false)
  })

  it('keeps one category or another, combined with the other filters', () => {
    const foodAndNight = { ...NO_FILTERS, categories: ['food', 'nightlife'] as const }
    expect(filterPlaces(places, foodAndNight, null)).toEqual([septime, bar])
    expect(filterPlaces(places, { ...foodAndNight, mustDo: true }, null)).toEqual([bar])
    expect(filterPlaces(places, { ...NO_FILTERS, hideVisited: true }, null)).toEqual([louvre, septime, bar, future])
    expect(passesFilters(future, { ...NO_FILTERS, categories: ['other'] })).toBe(true)
  })

  it('always keeps the selected place', () => {
    expect(filterPlaces(places, { ...NO_FILTERS, mustDo: true }, 'orsay')).toEqual([louvre, orsay, bar])
  })
})

describe('the part of the map in sight', () => {
  const lyon = place('lyon', { latitude: 45.76, longitude: 4.84 })
  const paris: [number, number, number, number] = [2.2, 48.8, 2.5, 48.9]

  it('keeps the places in it once asked, and only for the list', () => {
    const visibleOnly = { ...NO_FILTERS, visibleOnly: true }
    expect(filtersActive(visibleOnly)).toBe(true)
    expect(filterPlaces([louvre, lyon], visibleOnly, null, paris)).toEqual([louvre])
    expect(filterPlaces([louvre, lyon], visibleOnly, null)).toEqual([louvre, lyon])
    expect(filterPlaces([louvre, lyon], NO_FILTERS, null, paris)).toEqual([louvre, lyon])
  })

  it('reads a map seen across the antimeridian', () => {
    const fiji: [number, number, number, number] = [177, -19, 183, -15]
    expect(isInside({ longitude: -179.9, latitude: -16.5 }, fiji)).toBe(true)
    expect(isInside({ longitude: 178, latitude: -17 }, fiji)).toBe(true)
    expect(isInside({ longitude: 170, latitude: -17 }, fiji)).toBe(false)
  })
})

describe('toggleCategory', () => {
  it('ticks a category, then unticks it', () => {
    const ticked = toggleCategory(NO_FILTERS, 'food')
    expect(ticked.categories).toEqual(['food'])
    expect(filtersActive(ticked)).toBe(true)
    expect(toggleCategory(ticked, 'food').categories).toEqual([])
  })
})
