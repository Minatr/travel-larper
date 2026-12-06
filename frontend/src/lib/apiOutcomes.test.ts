import { describe, expect, it } from 'vitest'

import { barSegments, ringSegments, totalRequests } from './apiOutcomes.ts'

const counts = { ok: 1, cacheHit: 2, rateLimited: 0, failed: 1 }

describe('API outcomes', () => {
  it('adds up the requests', () => {
    expect(totalRequests(counts)).toBe(4)
  })

  it('puts the arcs one after the other around the ring, skipping an outcome without requests', () => {
    expect(ringSegments(counts, 100)).toEqual([
      { outcome: 'ok', length: 25, offset: 0 },
      { outcome: 'cacheHit', length: 50, offset: 25 },
      { outcome: 'failed', length: 25, offset: 75 },
    ])
  })

  it('stacks a bar from the bottom, scaled to the highest one', () => {
    expect(barSegments(counts, 8, 80)).toEqual([
      { outcome: 'ok', top: 70, height: 10 },
      { outcome: 'cacheHit', top: 50, height: 20 },
      { outcome: 'failed', top: 40, height: 10 },
    ])
  })
})
