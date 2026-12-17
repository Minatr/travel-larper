import { describe, expect, it } from 'vitest'

import { formatPrice, isWebLink, websiteLabel } from './placeDetails.ts'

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
