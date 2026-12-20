import type { Place, TimeRange, Week } from '../models/place.ts'
import { inSeason } from './placeHours.ts'

/** The range a day gets once ticked open: a usual working day, to adjust. */
export const DEFAULT_RANGE: TimeRange = { opens: '09:00', closes: '18:00' }

/** The most ranges a day keeps: the API's limit (a lunch break). */
export const MAX_RANGES_PER_DAY = 2

/** What the hours of a form are to become: a week typed by hand, or back to OpenStreetMap's (`osm`). */
export type HoursChoice = Week | 'osm'

/** Why a day of the grid cannot be saved: a range ending before it starts, or two ranges overlapping. */
export type DayError = 'order' | 'overlap'

const MINUTES_PER_HOUR = 60
// The last hour typed: 24:00 is written 00:00, the end of a range past midnight.
const LAST_HOUR = 23
const DAYS_PER_WEEK = 7

/** A week closed every day. */
export function closedWeek(): Week {
  return Array.from({ length: DAYS_PER_WEEK }, () => [])
}

/**
 * The week a grid starts from: the place's own, or the season of `month` (1 for January) for hours that change with
 * the months; a closed week when none is known.
 */
export function startingWeek(place: Place | undefined, month: number): Week {
  const hours = place?.hours
  const week = hours?.days ?? hours?.seasons?.find((season) => inSeason(season, month))?.days
  return week === undefined ? closedWeek() : week.map((ranges) => ranges.map((range) => ({ ...range })))
}

/**
 * Why a day cannot be saved, null when it can. A range ends after it starts, but the last of the day may end after
 * midnight (22:00–02:00); the second starts once the first has ended, at the same time at the earliest. As the API
 * checks them.
 */
export function dayError(ranges: TimeRange[]): DayError | null {
  for (const [index, range] of ranges.entries()) {
    const last = index === ranges.length - 1
    const opens = minutes(range.opens)
    const closes = minutes(range.closes)
    if (opens === closes || (closes < opens && !last)) {
      return 'order'
    }
    const previous = ranges[index - 1]
    if (previous !== undefined && opens < minutes(previous.closes)) {
      return 'overlap'
    }
  }
  return null
}

/** Whether every day of the week can be saved. */
export function validWeek(week: Week): boolean {
  return week.every((ranges) => dayError(ranges) === null)
}

/**
 * The ranges a day gets once ticked open: those of the nearest day open, before it first (a week is often filled in
 * order), then after it; a usual working day when none is open.
 */
export function rangesToOpen(week: Week, day: number): TimeRange[] {
  const before = week.slice(0, day).findLast((ranges) => ranges.length > 0)
  const after = week.slice(day + 1).find((ranges) => ranges.length > 0)
  const nearest = before ?? after ?? [DEFAULT_RANGE]
  return nearest.map((range) => ({ ...range }))
}

/** The week with every day as `day` is: the same hours all week, in one tap. */
export function copyDay(week: Week, day: number): Week {
  return week.map(() => week[day].map((range) => ({ ...range })))
}

/** The first day open, to copy over the week; null when all are closed. */
export function firstOpenDay(week: Week): number | null {
  const day = week.findIndex((ranges) => ranges.length > 0)
  return day < 0 ? null : day
}

/** Whether two weeks hold the same ranges. */
export function sameWeek(a: Week, b: Week): boolean {
  return a.every(
    (ranges, day) =>
      ranges.length === b[day].length &&
      ranges.every((range, index) => range.opens === b[day][index].opens && range.closes === b[day][index].closes),
  )
}

function minutes(clock: string): number {
  const [hours, mins] = clock.split(':').map(Number)
  return hours * MINUTES_PER_HOUR + mins
}

/**
 * A time as typed in the grid, made "HH:MM" on 24 hours: "9" is 09:00, "930" 09:30, "14h30" or "14.30" 14:30. Null
 * when it is no time of day.
 */
export function normalizeClock(text: string): string | null {
  const match = /^(\d{1,2})(?:[:h.]?(\d{2}))?$/.exec(text.trim().toLowerCase())
  if (match === null) {
    return null
  }
  const hours = Number(match[1])
  const mins = Number(match[2] ?? '0')
  if (hours > LAST_HOUR || mins >= MINUTES_PER_HOUR) {
    return null
  }
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}
