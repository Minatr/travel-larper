import { describe, expect, it } from 'vitest'

import type { Place, Week } from '../models/place.ts'
import {
  closedWeek,
  copyDay,
  dayError,
  firstOpenDay,
  normalizeClock,
  rangesToOpen,
  sameWeek,
  startingWeek,
  validWeek,
} from './hoursGrid.ts'

const range = (opens: string, closes: string) => ({ opens, closes })

const PLACE: Place = {
  id: 'p1',
  country: 'FR',
  name: 'Musée Bertrand',
  category: 'visit',
  latitude: 46.81,
  longitude: 1.69,
  mustDo: false,
  visited: false,
  paymentMethods: [],
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
}

describe('dayError', () => {
  it.each([
    [[], null],
    [[range('09:00', '18:00')], null],
    [[range('10:00', '12:00'), range('14:00', '18:00')], null],
    // The last range of the day may end after midnight.
    [[range('19:00', '23:00'), range('23:30', '02:00')], null],
    [[range('18:00', '09:00'), range('19:00', '20:00')], 'order'],
    [[range('09:00', '09:00')], 'order'],
    [[range('10:00', '14:00'), range('13:00', '18:00')], 'overlap'],
    [[range('10:00', '14:00'), range('14:00', '18:00')], null],
  ])('reads %j as %s', (ranges, want) => {
    expect(dayError(ranges)).toBe(want)
  })

  it('checks the whole week', () => {
    const week = closedWeek()
    expect(validWeek(week)).toBe(true)
    week[3] = [range('12:00', '11:00'), range('13:00', '14:00')]
    expect(validWeek(week)).toBe(false)
  })
})

describe('startingWeek', () => {
  const winter: Week = closedWeek().map(() => [range('14:00', '18:00')])
  const summer: Week = closedWeek().map(() => [range('10:00', '19:00')])

  it("starts from the place's week, or the season of the month", () => {
    expect(startingWeek({ ...PLACE, hours: { days: winter } }, 7)).toEqual(winter)
    const seasons = {
      seasons: [
        { fromMonth: 10, toMonth: 5, days: winter },
        { fromMonth: 6, toMonth: 9, days: summer },
      ],
    }
    expect(startingWeek({ ...PLACE, hours: seasons }, 7)).toEqual(summer)
    expect(startingWeek({ ...PLACE, hours: seasons }, 12)).toEqual(winter)
  })

  it('starts closed without hours, and copies what it starts from', () => {
    expect(startingWeek(undefined, 1)).toEqual(closedWeek())
    const place = { ...PLACE, hours: { days: winter } }
    startingWeek(place, 1)[0][0].opens = '08:00'
    expect(winter[0][0].opens).toBe('14:00')
  })
})

describe('copyDay and firstOpenDay', () => {
  it('copies the first day open over the week', () => {
    const week = closedWeek()
    week[1] = [range('10:00', '12:00'), range('14:00', '18:00')]

    expect(firstOpenDay(week)).toBe(1)
    const copied = copyDay(week, 1)
    expect(copied.every((ranges) => sameWeek([ranges], [week[1]]))).toBe(true)
    expect(firstOpenDay(closedWeek())).toBeNull()
  })

  it('tells two weeks apart', () => {
    const week = closedWeek()
    expect(sameWeek(week, closedWeek())).toBe(true)
    week[0] = [range('09:00', '18:00')]
    expect(sameWeek(week, closedWeek())).toBe(false)
  })
})

describe('normalizeClock', () => {
  it.each([
    ['9', '09:00'],
    ['09:30', '09:30'],
    ['930', '09:30'],
    ['14h30', '14:30'],
    ['14.30', '14:30'],
    [' 0 ', '00:00'],
    ['24:00', null],
    ['12:60', null],
    ['midi', null],
    ['', null],
  ])('reads %j as %s', (text, want) => {
    expect(normalizeClock(text)).toBe(want)
  })
})

describe('rangesToOpen', () => {
  const lunch = [range('12:00', '14:30'), range('19:00', '23:00')]
  const afternoon = [range('14:00', '18:00')]

  it('takes the nearest day open before, else after, else a working day', () => {
    const week = closedWeek()
    week[1] = afternoon
    week[4] = lunch

    expect(rangesToOpen(week, 3)).toEqual(afternoon)
    expect(rangesToOpen(week, 0)).toEqual(afternoon)
    expect(rangesToOpen(week, 6)).toEqual(lunch)
    expect(rangesToOpen(closedWeek(), 2)).toEqual([range('09:00', '18:00')])
  })

  it('copies the ranges it takes', () => {
    const week = closedWeek()
    week[0] = afternoon
    rangesToOpen(week, 1)[0].opens = '08:00'
    expect(afternoon[0].opens).toBe('14:00')
  })
})
