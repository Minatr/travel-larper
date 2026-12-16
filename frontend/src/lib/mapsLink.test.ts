import { describe, expect, it } from 'vitest'

import { pastedLink } from './mapsLink.ts'

describe('pastedLink', () => {
  it.each([
    'https://maps.app.goo.gl/AbC123',
    'Musée du Louvre\nhttps://maps.app.goo.gl/AbC123?g_st=ic',
    'https://goo.gl/maps/xyz',
    'https://www.google.com/maps/place/Louvre/@48.86,2.33,17z',
    'https://www.google.co.uk/maps/dir/Paris/Lyon',
    'https://maps.google.fr/?q=48.85,2.29',
  ])('recognizes a Google Maps link: %s', (text) => {
    expect(pastedLink(text)).toBe('googleMaps')
  })

  it.each([
    'https://www.tripadvisor.fr/Attraction-Louvre',
    'https://www.google.com/search?q=louvre',
    'https://goo.gl/photos/xyz',
    'https://google.evil.com/maps/place/x',
  ])('tells another site: %s', (text) => {
    expect(pastedLink(text)).toBe('other')
  })

  it('finds no link in words', () => {
    expect(pastedLink('rue Mercière')).toBeNull()
  })
})
