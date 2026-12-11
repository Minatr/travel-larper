import { describe, expect, it } from 'vitest'

import type { Place } from '../models/place.ts'
import { formatDegrees, missingFields, placeChanges } from './placeDraft.ts'

describe('missingFields', () => {
  it.each([
    [{ name: '', category: null, mustDo: false }, 'both'],
    [{ name: '   ', category: 'food' as const, mustDo: false }, 'name'],
    [{ name: 'Louvre', category: null, mustDo: true }, 'category'],
    [{ name: 'Louvre', category: 'visit' as const, mustDo: false }, null],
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
    expect(placeChanges(louvre, { name: ' Louvre ', category: 'visit', mustDo: false }, position)).toEqual({})
  })

  it('sends only what changed, and the position as a pair', () => {
    const fields = { name: 'Musée du Louvre', category: 'visit' as const, mustDo: true }

    expect(placeChanges(louvre, fields, { latitude: 48.861, longitude: 2.34 })).toEqual({
      name: 'Musée du Louvre',
      mustDo: true,
      latitude: 48.861,
      longitude: 2.34,
    })
  })
})
