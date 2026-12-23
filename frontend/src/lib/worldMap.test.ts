import { describe, expect, it } from 'vitest'

import { countryPath, projectPoint, WORLD_MAP_HEIGHT, WORLD_MAP_WIDTH } from './worldMap.ts'

describe('projectPoint', () => {
  it('puts the meridians at the edges and in the middle', () => {
    expect(projectPoint([-180, 0])[0]).toBe(0)
    expect(projectPoint([0, 0])[0]).toBe(WORLD_MAP_WIDTH / 2)
    expect(projectPoint([180, 0])[0]).toBe(WORLD_MAP_WIDTH)
  })

  it('keeps the north at the top, and stops at 60° south', () => {
    const [, paris] = projectPoint([2.35, 48.85])
    const [, quito] = projectPoint([-78.5, -0.2])

    expect(paris).toBeLessThan(quito)
    expect(projectPoint([0, -89])[1]).toBe(WORLD_MAP_HEIGHT)
  })
})

describe('countryPath', () => {
  it('draws each ring as a closed path', () => {
    const square = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 0],
        ],
      ],
    }

    expect(countryPath(square)).toMatch(/^M500 [\d.]+L[\d. L]+Z$/)
  })

  it('leaves out what lies below 60° south', () => {
    const antarctica = {
      type: 'MultiPolygon' as const,
      coordinates: [
        [
          [
            [0, -80],
            [10, -80],
            [10, -70],
            [0, -80],
          ],
        ],
      ],
    }

    expect(countryPath(antarctica)).toBe('')
  })
})
