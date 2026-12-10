import { describe, expect, it } from 'vitest'

import { formatDegrees, missingFields } from './placeDraft.ts'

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
