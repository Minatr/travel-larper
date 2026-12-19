import { describe, expect, it } from 'vitest'

import type { Place } from '../models/place.ts'
import {
  duplicateOf,
  EMPTY_FIELDS,
  fieldsOf,
  formatDegrees,
  hasInput,
  invalidDetail,
  missingFields,
  placeChanges,
} from './placeDraft.ts'

describe('missingFields', () => {
  it.each([
    [{ ...EMPTY_FIELDS, name: '', category: null, mustDo: false }, 'both'],
    [{ ...EMPTY_FIELDS, name: '   ', category: 'food' as const, mustDo: false }, 'name'],
    [{ ...EMPTY_FIELDS, name: 'Louvre', category: null, mustDo: true }, 'category'],
    [{ ...EMPTY_FIELDS, name: 'Louvre', category: 'visit' as const, mustDo: false }, null],
  ])('tells what %o lacks', (fields, missing) => {
    expect(missingFields(fields)).toBe(missing)
  })
})

describe('formatDegrees', () => {
  it('prints 4 decimals without the sign, in the language of the page', () => {
    expect(formatDegrees(48.86061, 'fr')).toBe('48,8606')
    expect(formatDegrees(-60.88, 'en')).toBe('60.8800')
  })
})

describe('placeChanges', () => {
  const louvre: Place = {
    id: 'p1',
    country: 'FR',
    name: 'Louvre',
    category: 'visit',
    latitude: 48.86,
    longitude: 2.34,
    mustDo: false,
    visited: true,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  }
  const position = { latitude: 48.86, longitude: 2.34 }

  it('finds nothing to change in an untouched form', () => {
    expect(
      placeChanges(louvre, { ...EMPTY_FIELDS, name: ' Louvre ', category: 'visit', mustDo: false }, position),
    ).toEqual({})
  })

  it('sends only what changed, and the position as a pair with its address', () => {
    const fields = { ...EMPTY_FIELDS, name: 'Musée du Louvre', category: 'visit' as const, mustDo: true }
    const address = { label: 'Rue de Rivoli, Paris', city: 'Paris' }

    expect(placeChanges(louvre, fields, { latitude: 48.861, longitude: 2.34 }, address)).toEqual({
      name: 'Musée du Louvre',
      mustDo: true,
      latitude: 48.861,
      longitude: 2.34,
      address: 'Rue de Rivoli, Paris',
      city: 'Paris',
    })
  })

  it('clears the address of a place moved where none is known', () => {
    const fields = { ...EMPTY_FIELDS, name: louvre.name, category: louvre.category, mustDo: louvre.mustDo }

    expect(placeChanges(louvre, fields, { latitude: 43.2, longitude: 5.3 }, null)).toMatchObject({
      address: '',
      city: '',
    })
  })

  it('leaves the address alone while the pin stays', () => {
    const fields = { ...EMPTY_FIELDS, name: 'Musée du Louvre', category: louvre.category, mustDo: louvre.mustDo }

    expect(placeChanges(louvre, fields, louvre, null)).toEqual({ name: 'Musée du Louvre' })
  })
})

describe('hasInput', () => {
  const position = { latitude: 48.86, longitude: 2.34 }

  it.each([
    [EMPTY_FIELDS, false],
    [{ ...EMPTY_FIELDS, name: '  ' }, false],
    [{ ...EMPTY_FIELDS, name: 'Louvre' }, true],
    [{ ...EMPTY_FIELDS, category: 'food' as const }, true],
    [{ ...EMPTY_FIELDS, mustDo: true }, true],
  ])('finds something typed in a new place %o: %s', (fields, expected) => {
    expect(hasInput({ step: 'form', position, fields })).toBe(expected)
  })

  it('finds nothing typed in a place found by the search, until its fields change', () => {
    const found = { ...EMPTY_FIELDS, name: 'Musée du Louvre', category: 'visit' as const, mustDo: false }

    expect(hasInput({ step: 'form', position, fields: found, found })).toBe(false)
    expect(hasInput({ step: 'form', position, fields: { ...found, mustDo: true }, found })).toBe(true)
  })
})

describe('duplicateOf', () => {
  const louvre: Place = {
    id: 'p1',
    country: 'FR',
    name: 'Musée du Louvre',
    category: 'visit',
    latitude: 48.8606,
    longitude: 2.3376,
    mustDo: false,
    visited: false,
    createdAt: '',
    updatedAt: '',
  }
  // About 700 m east, and about 1.5 km.
  const near = { latitude: 48.8606, longitude: 2.3476 }
  const far = { latitude: 48.8606, longitude: 2.3576 }

  it('finds a place of the same name nearby, whatever the case, the accents and the spaces', () => {
    expect(duplicateOf([louvre], '  musee   du LOUVRE', near, null)).toBe(louvre)
  })

  it.each([
    ['another name', 'Le Baron', near, null],
    ['further away', 'Musée du Louvre', far, null],
    ['the place being changed', 'Musée du Louvre', near, 'p1'],
  ])('finds none for %s', (_, name, position, exceptId) => {
    expect(duplicateOf([louvre], name, position, exceptId)).toBeNull()
  })
})

describe('the details', () => {
  const louvre: Place = {
    id: 'p1',
    country: 'FR',
    name: 'Louvre',
    category: 'visit',
    mustDo: false,
    visited: false,
    latitude: 48.86,
    longitude: 2.34,
    priceCents: 2200,
    priceCurrency: 'EUR',
    website: 'https://www.louvre.fr',
    createdAt: '',
    updatedAt: '',
  }

  it('reads a place into its form, and back unchanged', () => {
    const fields = fieldsOf(louvre)

    expect(fields).toMatchObject({ price: '22', currency: 'EUR', website: 'https://www.louvre.fr', notes: '' })
    expect(placeChanges(louvre, fields, louvre)).toEqual({})
  })

  it('sends what changed, and clears what was emptied', () => {
    const fields = { ...fieldsOf(louvre), price: '', website: 'louvre.fr/en', notes: ' Book ahead ' }

    expect(placeChanges(louvre, fields, louvre)).toEqual({
      priceCurrency: '',
      website: 'https://louvre.fr/en',
      notes: 'Book ahead',
    })
  })

  it('sends a new price with its currency', () => {
    const fields = { ...fieldsOf(louvre), price: '24,5' }

    expect(placeChanges(louvre, fields, louvre)).toEqual({ priceCents: 2450, priceCurrency: 'EUR' })
  })

  it.each([
    [{ price: '12 euros', currency: 'EUR' }, 'price'],
    [{ price: '12', currency: '' }, 'price'],
    [{ website: 'javascript:alert(1)' }, 'website'],
    [{ price: '12', currency: 'EUR', website: 'louvre.fr' }, null],
  ])('finds what cannot be saved in %j: %j', (details, want) => {
    expect(invalidDetail({ ...EMPTY_FIELDS, ...details })).toBe(want)
  })

  it('counts typed details as input, not the currency alone', () => {
    const draft = { step: 'form' as const, position: louvre }
    expect(hasInput({ ...draft, fields: { ...EMPTY_FIELDS, notes: 'Nice' } })).toBe(true)
    expect(hasInput({ ...draft, fields: { ...EMPTY_FIELDS, currency: 'EUR' } })).toBe(false)
  })
})
