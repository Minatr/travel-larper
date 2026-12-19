import { describe, expect, it } from 'vitest'

import { formatPrice, isWebLink, normalizedWebsite, parsePrice, priceText, websiteLabel } from './placeDetails.ts'

describe('formatPrice', () => {
  it.each([
    [2500, 'EUR', 'fr', '25 €'],
    [1250, 'EUR', 'fr', '12,50 €'],
    [2500, 'EUR', 'en', '€25'],
    [150000, 'JPY', 'en', '¥1,500'],
    [0, 'EUR', 'en', '€0'],
  ])('writes %i cents of %s in %s', (cents, currency, locale, want) => {
    // Intl separates the amount and the symbol with a no-break space.
    expect(formatPrice(cents, currency, locale).replace(/\s/g, ' ')).toBe(want)
  })

  it('shows the code of a currency without a symbol', () => {
    expect(formatPrice(500, 'ZZZ', 'en')).toContain('ZZZ')
  })
})

describe('isWebLink', () => {
  it.each([
    ['https://www.louvre.fr', true],
    ['http://example.com/menu', true],
    ['javascript:alert(1)', false],
    ['ftp://example.com', false],
    ['louvre.fr', false],
  ])('%s: %s', (link, want) => {
    expect(isWebLink(link)).toBe(want)
  })
})

describe('websiteLabel', () => {
  it('keeps the site name, without www nor the path', () => {
    expect(websiteLabel('https://www.louvre.fr/visit?lang=fr')).toBe('louvre.fr')
    expect(websiteLabel('https://booking.example.com/r/123')).toBe('booking.example.com')
  })
})

describe('parsePrice', () => {
  it.each([
    ['', undefined],
    ['  ', undefined],
    ['22', 2200],
    ['12,5', 1250],
    ['12.50', 1250],
    ['0', 0],
    ['1 500', 150000],
    ['12,505', null],
    ['-3', null],
    ['12 euros', null],
    ['1e3', null],
  ])('reads %j as %j cents', (text, want) => {
    expect(parsePrice(text)).toBe(want)
  })

  it('works on the text, never through a float', () => {
    // 0.29 * 100 is 28.999999999999996 in floats.
    expect(parsePrice('0,29')).toBe(29)
  })
})

describe('priceText', () => {
  it('writes cents back for the form', () => {
    expect(priceText(2200)).toBe('22')
    expect(priceText(1205)).toBe('12.05')
  })
})

describe('normalizedWebsite', () => {
  it.each([
    ['', ''],
    [' louvre.fr ', 'https://louvre.fr'],
    ['http://example.com', 'http://example.com'],
    ['javascript:alert(1)', 'javascript:alert(1)'],
  ])('makes %j a link: %j', (text, want) => {
    expect(normalizedWebsite(text)).toBe(want)
  })
})
