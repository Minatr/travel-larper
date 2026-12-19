import { describe, expect, it } from 'vitest'

import type { Place } from '../models/place.ts'
import { categoryColor, placesToName, shownCategory, usedCategories } from './placeCategories.ts'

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

describe('shownCategory and categoryColor', () => {
  it('keep a known category', () => {
    expect(shownCategory('food')).toBe('food')
    expect(categoryColor('food')).toBe('#e5484d')
  })

  it('show an unknown category as "other"', () => {
    expect(shownCategory('spa')).toBe('other')
    expect(categoryColor('spa')).toBe(categoryColor('other'))
  })
})

describe('usedCategories', () => {
  it("lists each category once, in the list's order", () => {
    const places = [place('a', { category: 'food' }), place('b'), place('c', { category: 'food' })]

    expect(usedCategories(places)).toEqual(['visit', 'food'])
  })
})

describe('placesToName', () => {
  it('names the places to do absolutely first, then the others in their order', () => {
    const places = [place('a'), place('b', { mustDo: true }), place('c'), place('d', { mustDo: true })]

    expect(placesToName(places, 3).map(({ name }) => name)).toEqual(['b', 'd', 'a'])
  })
})
