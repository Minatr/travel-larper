import { describe, expect, it } from 'vitest'

import { directionsUrl, searchAroundUrl } from './googleMaps.ts'

const LOUVRE = { latitude: 48.8606, longitude: 2.3376 }

describe('Google Maps links', () => {
  it('leads to a place by its coordinates', () => {
    expect(directionsUrl(LOUVRE)).toBe('https://www.google.com/maps/dir/?api=1&destination=48.8606,2.3376')
  })

  it('searches around a place, the words encoded', () => {
    expect(searchAroundUrl('distributeurs de billets', LOUVRE)).toBe(
      'https://www.google.com/maps/search/distributeurs%20de%20billets/@48.8606,2.3376,15z',
    )
  })
})
