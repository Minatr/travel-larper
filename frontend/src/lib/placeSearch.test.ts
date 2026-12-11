import { describe, expect, it } from 'vitest'

import { areaOf, MAX_FOUND_PLACES, placesMatching, searchable, whereIs } from './placeSearch.ts'

describe('searchable', () => {
  it('ignores the case and the accents', () => {
    expect(searchable('Église Saint-Étienne')).toBe('eglise saint-etienne')
  })
})

describe('placesMatching, by address', () => {
  const paul = { name: 'Chez Paul', address: '12 Rue Mercière, Lyon', city: 'Lyon' }

  it('finds a place renamed after its address, and says where it is', () => {
    expect(placesMatching([paul], 'rue merciere')).toEqual([paul])
    expect(whereIs(paul, 'rue merciere')).toBe('12 Rue Mercière, Lyon')
    // Found by its name: its town is enough.
    expect(whereIs(paul, 'paul')).toBe('Lyon')
  })
})

describe('placesMatching', () => {
  const places = [{ name: 'Musée du Louvre' }, { name: 'Louvre Lens' }, { name: 'Le Comptoir' }, { name: 'Église' }]

  it('puts the names starting with the query first', () => {
    expect(placesMatching(places, 'louvre').map(({ name }) => name)).toEqual(['Louvre Lens', 'Musée du Louvre'])
  })

  it('finds a name typed without its accents', () => {
    expect(placesMatching(places, ' eglise ').map(({ name }) => name)).toEqual(['Église'])
  })

  it('finds nothing for a blank query', () => {
    expect(placesMatching(places, '  ')).toEqual([])
  })

  it(`lists ${MAX_FOUND_PLACES} places at most`, () => {
    const many = Array.from({ length: 20 }, (_, index) => ({ name: `Bar ${index}` }))

    expect(placesMatching(many, 'bar')).toHaveLength(MAX_FOUND_PLACES)
  })
})

describe('areaOf', () => {
  const insets = [
    { id: 'guadeloupe', bounds: [-61.9, 15.8, -61, 16.6] as [number, number, number, number] },
    { id: 'wallis-and-futuna', bounds: [177.9, -14.4, 183.9, -13.1] as [number, number, number, number] },
  ]

  it('finds the distant territory holding a place', () => {
    expect(areaOf(insets, { longitude: -61.5, latitude: 16.2 })).toBe('guadeloupe')
  })

  it('finds it across the antimeridian', () => {
    expect(areaOf(insets, { longitude: -176.2, latitude: -13.3 })).toBe('wallis-and-futuna')
  })

  it('gives null for the mainland', () => {
    expect(areaOf(insets, { longitude: 2.34, latitude: 48.86 })).toBeNull()
  })
})
