import type { ApiCallCounts } from '../models/admin.ts'

/** The outcomes of a request, in the order they are drawn: stacked from the bottom, around the donut. */
export const OUTCOMES = ['ok', 'cacheHit', 'rateLimited', 'failed'] as const

/** An outcome of a request to a service. */
export type Outcome = (typeof OUTCOMES)[number]

/** All the requests of `counts`. */
export function totalRequests(counts: ApiCallCounts): number {
  return counts.ok + counts.cacheHit + counts.rateLimited + counts.failed
}

/** One outcome's arc of a ring of `circumference`: its length, and where it starts along the ring. */
export type RingSegment = { outcome: Outcome; length: number; offset: number }

/** The arcs of the outcomes around a ring, one after the other; none for an outcome without any request. */
export function ringSegments(counts: ApiCallCounts, circumference: number): RingSegment[] {
  const total = totalRequests(counts)
  const segments: RingSegment[] = []
  let offset = 0
  for (const outcome of OUTCOMES) {
    if (counts[outcome] > 0) {
      const length = (counts[outcome] / total) * circumference
      segments.push({ outcome, length, offset })
      offset += length
    }
  }
  return segments
}

/** One outcome's part of a bar: its top and its height, from a bottom at `height`. */
export type BarSegment = { outcome: Outcome; top: number; height: number }

/** The parts of one bar, stacked from the bottom, scaled so that `highest` requests fill `height`. */
export function barSegments(slice: ApiCallCounts, highest: number, height: number): BarSegment[] {
  const segments: BarSegment[] = []
  let top = height
  for (const outcome of OUTCOMES) {
    const part = (slice[outcome] / highest) * height
    if (part > 0) {
      top -= part
      segments.push({ outcome, top, height: part })
    }
  }
  return segments
}
