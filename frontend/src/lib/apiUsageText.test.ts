import { describe, expect, it } from 'vitest'

import { formatBytes, sliceRange, storageLevel } from './apiUsageText.ts'

// Built in local time, as the panel shows it; the formatter's thin and no-break spaces are made plain to compare.
const now = new Date(2026, 11, 6, 19, 36)
const plain = (text: string) => text.replace(/\s/g, ' ')

describe('sliceRange', () => {
  it('names an hour of the last 24 hours, the last one ending now', () => {
    expect(plain(sliceRange('24h', 23, 24, now, 'fr'))).toBe('18:36 – 19:36')
    expect(plain(sliceRange('24h', 0, 24, now, 'en'))).toBe('7:36 – 8:36 PM')
  })

  it('names a day of the last 30 days, from one hour to the same hour the next day', () => {
    expect(plain(sliceRange('30d', 28, 30, now, 'fr'))).toBe('4 déc., 19 h – 5 déc., 19 h')
  })
})

describe('formatBytes', () => {
  it.each([
    [512, '512 byte'],
    [41_000, '41 kB'],
    [1_250_000, '1.3 MB'],
    [10e9, '10 GB'],
  ])('writes %d bytes as %s', (bytes, want) => {
    expect(formatBytes(bytes, 'en')).toBe(want)
  })
})

describe('storageLevel', () => {
  it.each([
    [7_000_000_000, 'ok'],
    [7_200_000_000, 'nearlyFull'],
    [9_000_000_000, 'full'],
  ])('reads %d bytes of 9 GB as %s', (used, want) => {
    expect(storageLevel(used, 9_000_000_000)).toBe(want)
  })
})
