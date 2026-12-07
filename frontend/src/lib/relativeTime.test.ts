import { describe, expect, it } from 'vitest'

import { timeAgo } from './relativeTime.ts'

const NOW = new Date('2026-12-06T12:00:00Z')

describe('timeAgo', () => {
  it.each([
    ['2026-12-06T11:59:30Z', 'en', 'now'],
    ['2026-12-06T11:20:00Z', 'en', '40 minutes ago'],
    ['2026-12-06T09:00:00Z', 'en', '3 hours ago'],
    ['2026-12-05T11:00:00Z', 'en', 'yesterday'],
    ['2026-12-03T12:00:00Z', 'fr', 'il y a 3 jours'],
  ])('tells %s as "%s" in %s', (date, language, expected) => {
    expect(timeAgo(new Date(date), NOW, language)).toBe(expected)
  })
})
