import { describe, expect, it } from 'vitest'

import type { PlaceHours, TimeRange } from '../models/place.ts'
import { dayName, formatClock, formatRanges, localTime, openingStatus } from './placeHours.ts'

const range = (opens: string, closes: string): TimeRange => ({ opens, closes })

// Monday first: a restaurant open for lunch and dinner, closed on Sunday; on Saturday, until 2 in the morning.
const restaurant: PlaceHours = {
  days: [
    [range('12:00', '14:30'), range('19:00', '23:00')],
    [range('12:00', '14:30'), range('19:00', '23:00')],
    [range('12:00', '14:30'), range('19:00', '23:00')],
    [range('12:00', '14:30'), range('19:00', '23:00')],
    [range('12:00', '14:30'), range('19:00', '23:00')],
    [range('19:00', '02:00')],
    [],
  ],
}

// 2026-12-14 is a Monday. In Paris, UTC+1 in December.
const parisTime = (day: number, time: string) => new Date(`2026-12-${14 + day}T${time}:00+01:00`)

describe('localTime', () => {
  it("reads the place's own day and time, not the phone's", () => {
    const now = new Date('2026-12-14T23:30:00Z')
    expect(localTime(now, 'Europe/Paris')).toEqual({ day: 1, minutes: 30 })
    expect(localTime(now, 'America/New_York')).toEqual({ day: 0, minutes: 18 * 60 + 30 })
  })
})

describe('openingStatus', () => {
  it.each([
    ['during lunch', parisTime(0, '13:00'), { open: true, closes: '14:30' }],
    ['between lunch and dinner', parisTime(0, '16:00'), { open: false, next: { inDays: 0, day: 0, opens: '19:00' } }],
    ['after dinner', parisTime(0, '23:30'), { open: false, next: { inDays: 1, day: 1, opens: '12:00' } }],
    ['on Saturday night', parisTime(5, '23:30'), { open: true, closes: '02:00' }],
    ['on Sunday, past the night', parisTime(6, '01:00'), { open: true, closes: '02:00' }],
    ['on Sunday', parisTime(6, '15:00'), { open: false, next: { inDays: 1, day: 0, opens: '12:00' } }],
    ['at closing time', parisTime(0, '14:30'), { open: false, next: { inDays: 0, day: 0, opens: '19:00' } }],
  ])('%s', (_, now, want) => {
    expect(openingStatus(restaurant, 'Europe/Paris', now)).toEqual(want)
  })

  it('never closes when open all day every day', () => {
    const always: PlaceHours = { days: Array.from({ length: 7 }, () => [range('00:00', '24:00')]) }
    expect(openingStatus(always, 'Europe/Paris', parisTime(2, '03:00'))).toEqual({ open: true, closes: null })
  })

  it('opens again on no day when closed all week', () => {
    const never: PlaceHours = { days: Array.from({ length: 7 }, () => []) }
    expect(openingStatus(never, 'Europe/Paris', parisTime(2, '12:00'))).toEqual({ open: false, next: null })
  })
})

describe('formatting', () => {
  it('writes hours as the user reads them', () => {
    expect(formatClock('23:00', 'fr')).toBe('23:00')
    expect(formatClock('09:00', 'fr')).toBe('09:00')
    expect(formatClock('23:00', 'en').replace(/\s/g, ' ')).toBe('11:00 PM')
    expect(formatClock('09:00', 'en').replace(/\s/g, ' ')).toBe('9:00 AM')
    expect(formatClock('24:00', 'fr')).toBe('00:00')
  })

  it('writes the ranges of a day', () => {
    expect(formatRanges(restaurant.days[0], 'fr')).toBe('12:00–14:30, 19:00–23:00')
    expect(formatRanges([], 'fr')).toBe('')
  })

  it('names the days, Monday first', () => {
    expect(dayName(0, 'fr')).toBe('Lundi')
    expect(dayName(6, 'en')).toBe('Sunday')
    expect(dayName(1, 'fr', { capitalized: false })).toBe('mardi')
    expect(dayName(1, 'en', { capitalized: false })).toBe('Tuesday')
  })
})
