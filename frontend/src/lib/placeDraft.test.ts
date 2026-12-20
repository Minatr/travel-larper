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
  hoursChange,
  osmOffer,
  osmTarget,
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
    paymentMethods: [],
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
    paymentMethods: [],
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
    paymentMethods: [],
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

  it('sends a new phone and means of payment, whatever their order', () => {
    const place = { ...louvre, paymentMethods: ['card' as const, 'cash' as const] }

    expect(placeChanges(place, { ...fieldsOf(place), paymentMethods: ['cash', 'card'] }, place)).toEqual({})
    expect(placeChanges(place, { ...fieldsOf(place), paymentMethods: [], phone: ' 01 40 20 50 50 ' }, place)).toEqual({
      paymentMethods: [],
      phone: '01 40 20 50 50',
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
    [{ price: '1000000000', currency: 'EUR' }, null],
    [{ price: '1000000000,01', currency: 'EUR' }, 'priceTooHigh'],
    [{ price: '2 000 000 000', currency: 'EUR' }, 'priceTooHigh'],
    [{ phone: 'call us' }, 'phone'],
    [{ phone: '+1 2' }, 'phone'],
    [{ price: '12', currency: 'EUR', website: 'louvre.fr' }, null],
  ])('finds what cannot be saved in %j: %j', (details, want) => {
    expect(invalidDetail({ ...EMPTY_FIELDS, ...details })).toBe(want)
  })

  it('counts typed details as input, not the currency alone', () => {
    const draft = { step: 'form' as const, position: louvre }
    expect(hasInput({ ...draft, fields: { ...EMPTY_FIELDS, notes: 'Nice' } })).toBe(true)
    expect(hasInput({ ...draft, fields: { ...EMPTY_FIELDS, paymentMethods: ['cash'] } })).toBe(true)
    expect(hasInput({ ...draft, fields: { ...EMPTY_FIELDS, currency: 'EUR' } })).toBe(false)
  })
})

describe('osmTarget', () => {
  const PARIS = { latitude: 48.86, longitude: 2.33 }
  const found = { ...EMPTY_FIELDS, name: ' Café Marly ' }

  it('asks by the object found, or else by the name a link came with', () => {
    const draft = { step: 'form' as const, position: PARIS, fields: EMPTY_FIELDS }

    expect(osmTarget({ ...draft, osmRef: 'way/1', found })).toEqual({ osmRef: 'way/1' })
    expect(osmTarget({ ...draft, found })).toEqual({ ...PARIS, name: 'Café Marly' })
  })

  it('asks nothing for a place named by hand, or being changed', () => {
    const draft = { step: 'form' as const, position: PARIS, fields: { ...EMPTY_FIELDS, name: 'Chez moi' } }

    expect(osmTarget(draft)).toBeNull()
    const editing: Place = {
      id: 'p1',
      country: 'FR',
      name: 'Chez moi',
      category: 'other',
      latitude: 48.86,
      longitude: 2.33,
      mustDo: false,
      visited: false,
      paymentMethods: [],
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    }
    expect(osmTarget({ ...draft, osmRef: 'way/1', editing })).toBeNull()
  })
})

describe('osmOffer', () => {
  const info = {
    website: 'https://www.louvre.fr',
    phone: '+33 1 40 20 53 17',
    free: true,
    paymentMethods: ['card' as const],
  }

  it('offers what OpenStreetMap knows for the empty fields, free entry as a price of 0', () => {
    expect(osmOffer(info, EMPTY_FIELDS)).toEqual({
      website: 'https://www.louvre.fr',
      phone: '+33 1 40 20 53 17',
      price: '0',
      paymentMethods: ['card'],
    })
  })

  it('never offers over what is typed, and nothing when OpenStreetMap knows nothing', () => {
    const typed = { ...EMPTY_FIELDS, website: 'mine.fr', phone: '01', price: '12', paymentMethods: ['cash' as const] }

    expect(osmOffer(info, typed)).toEqual({})
    expect(osmOffer({ paymentMethods: [] }, EMPTY_FIELDS)).toEqual({})
  })
})

describe('hoursChange', () => {
  const louvre: Place = {
    id: 'p1',
    country: 'FR',
    name: 'Musée du Louvre',
    category: 'visit',
    latitude: 48.8606,
    longitude: 2.3376,
    mustDo: false,
    visited: false,
    paymentMethods: [],
    createdAt: '',
    updatedAt: '',
  }
  const week = Array.from({ length: 7 }, () => [{ opens: '10:00', closes: '18:00' }])
  const manual = { ...louvre, hours: { days: week }, hoursStatus: 'manual' as const }

  it('sets a week typed, unless the same as the one set by hand', () => {
    expect(hoursChange(undefined, week)).toBe(week)
    expect(hoursChange({ ...louvre, hours: { days: week }, hoursStatus: 'found' }, week)).toBe(week)
    expect(
      hoursChange(
        manual,
        week.map((ranges) => [...ranges]),
      ),
    ).toBeNull()
  })

  it('goes back to OpenStreetMap only from hours set by hand, and leaves them alone untouched', () => {
    expect(hoursChange(manual, 'osm')).toBe('osm')
    expect(hoursChange(louvre, 'osm')).toBeNull()
    expect(hoursChange(manual, null)).toBeNull()
  })
})
