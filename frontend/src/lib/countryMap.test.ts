import type { MultiPolygon } from 'geojson'
import { describe, expect, it } from 'vitest'

import { countryMapFile, countryMapFromFile } from './countryMap.ts'
import { countryMapData } from './countryMapData.ts'
import { findInset } from './territories.ts'

const empty: MultiPolygon = { type: 'MultiPolygon', coordinates: [] }

describe('countryMapFromFile', () => {
  it('finds the distant territories of the file', () => {
    const file = { bounds: [0, 0, 1, 1] as const, labelArea: empty, mainShape: empty, insets: [] }
    const map = countryMapFromFile('FR', {
      ...file,
      bounds: [0, 0, 1, 1],
      insets: [{ id: 'reunion', bounds: [55, -22, 56, -20], shape: empty }],
    })

    expect(map.insets).toEqual([{ inset: findInset('FR', 'reunion'), bounds: [55, -22, 56, -20], shape: empty }])
    expect(map.code).toBe('FR')
  })

  it('leaves out a territory the app no longer knows', () => {
    const map = countryMapFromFile('FR', {
      bounds: [0, 0, 1, 1],
      labelArea: empty,
      mainShape: empty,
      insets: [{ id: 'atlantis', bounds: [0, 0, 1, 1], shape: empty }],
    })

    expect(map.insets).toEqual([])
  })
})

describe('countryMapFile', () => {
  it('keeps what the page needs, with light thumbnails, and reads back the same', () => {
    // A circle of 2,000 points: its thumbnail keeps far fewer.
    const ring = Array.from({ length: 2000 }, (_, index) => {
      const angle = (index / 2000) * 2 * Math.PI
      return [2.5 + 2 * Math.cos(angle), 47.5 + 2 * Math.sin(angle)]
    })
    ring.push(ring[0])
    const shape: MultiPolygon = { type: 'MultiPolygon', coordinates: [[ring]] }
    const computed = countryMapData('FR', shape, shape, null)
    if (computed === null) {
      throw new Error('no map')
    }

    const file = countryMapFile(computed)

    expect(file.bounds).toEqual(computed.bounds)
    expect(file.mainShape.coordinates[0][0].length).toBeLessThan(400)
    expect(countryMapFromFile('FR', file).bounds).toEqual(computed.bounds)
  })
})
