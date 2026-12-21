import { describe, expect, it } from 'vitest'

import { initialOf, languageName, monthYear, passportLine, passportNumber, signatureCode } from './passport.ts'

describe('passportLine', () => {
  it('prints the name in capitals, filled with <', () => {
    expect(passportLine('Martin B.')).toBe(`P<TLRMARTIN<B<${'<'.repeat(30)}`)
  })

  it('drops the accents and replaces any other character', () => {
    expect(passportLine('Léa-Zoé 🙂').startsWith('P<TLRLEA<ZOE<<')).toBe(true)
  })

  it('keeps the same length, whatever the name', () => {
    expect(passportLine('A'.repeat(60))).toHaveLength(passportLine('Bob').length)
  })
})

describe('initialOf', () => {
  it('takes the first character, emoji included', () => {
    expect(initialOf('martin')).toBe('M')
    expect(initialOf('🙂 Bob')).toBe('🙂')
  })
})

describe('monthYear', () => {
  it('shows the month and the year in the language asked', () => {
    // Mid-month: the same month in any time zone.
    expect(monthYear('2026-11-15T12:00:00Z', 'en')).toBe('Nov 2026')
    expect(monthYear('2026-11-15T12:00:00Z', 'fr')).toBe('nov. 2026')
  })
})

describe('passportNumber', () => {
  it('prints the start of the id in two groups', () => {
    expect(passportNumber('6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60')).toBe('TL 6F1C 2A9E')
  })
})

describe('languageName', () => {
  it('names a language in itself', () => {
    expect(languageName('fr')).toBe('français')
    expect(languageName('en')).toBe('English')
  })
})

describe('signatureCode', () => {
  it('keeps what Code 39 prints, between its asterisks', () => {
    expect(signatureCode('Léa-Zoé B.')).toBe('*LEAZOE B*')
  })
})
