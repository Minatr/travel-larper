import type { HoursSeason, TimeRange, Week } from '../models/place.ts'

/** Minutes in a day: "24:00", the latest a range closes on its own day. */
const MINUTES_PER_DAY = 24 * 60
/** Days in the week, Monday first as the API sends them. */
const DAYS_PER_WEEK = 7
const MONTHS_PER_YEAR = 12
/** A Monday, for the names of the days: 2024-01-01 was one (UTC, at noon so that no time zone moves it). */
const SOME_MONDAY = Date.UTC(2024, 0, 1, 12)
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000

/** What is open right now, in the place's own time. */
export type OpeningStatus =
  /** Open: until `closes` ("HH:MM"), or all day and night when it never closes. */
  | { open: true; closes: string | null }
  /**
   * Closed: opens again `inDays` days from today (0: later today), on `day` (0 for Monday), at `opens`; or not this
   * week (`null`).
   */
  | { open: false; next: NextOpening | null }

/** When a closed place opens again. */
export type NextOpening = { inDays: number; day: number; opens: string }

type Minutes = { opens: number; closes: number }

function minutes(clock: string): number {
  const [hours, mins] = clock.split(':').map(Number)
  return hours * 60 + mins
}

function toMinutes(range: TimeRange): Minutes {
  return { opens: minutes(range.opens), closes: minutes(range.closes) }
}

// A range closing at or before its opening ends the next day (22:00 to 02:00).
function endsNextDay({ opens, closes }: Minutes): boolean {
  return closes <= opens
}

/**
 * The month (1 for January), the day of the week (0 for Monday) and the minutes since midnight at `now` in
 * `timeZone`: the place's own time, not the phone's (a museum in New York is not open at 3 p.m. in Paris).
 */
export function localTime(now: Date, timeZone: string): { month: number; day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(part('weekday'))
  return { month: Number(part('month')), day, minutes: Number(part('hour')) * 60 + Number(part('minute')) }
}

/** Whether a season holds in `month` (1 for January), one wrapping past December included. */
export function inSeason({ fromMonth, toMonth }: HoursSeason, month: number): boolean {
  return fromMonth <= toMonth ? month >= fromMonth && month <= toMonth : month >= fromMonth || month <= toMonth
}

/** The month after a season ends, when other hours start (1 for January). */
export function monthAfter({ toMonth }: HoursSeason): number {
  return (toMonth % MONTHS_PER_YEAR) + 1
}

/** The name of a month, 1 being January, in the user's language: "octobre", or short, "oct.". */
export function monthName(month: number, locale: string, { short = false } = {}): string {
  const date = new Date(Date.UTC(2024, month - 1, 15))
  return new Intl.DateTimeFormat(locale, { month: short ? 'short' : 'long', timeZone: 'UTC' }).format(date)
}

/** Whether the place is open at `now` in its time zone, by `week`, and until when, or when it opens again. */
export function openingStatus(days: Week, timeZone: string, now: Date): OpeningStatus {
  const { day, minutes: time } = localTime(now, timeZone)
  const week = days.map((ranges) => ranges.map(toMinutes))
  const yesterday = week[(day + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK]
  // Still open from last night: a range of yesterday that ends this morning.
  const fromLastNight = yesterday.find((range) => endsNextDay(range) && time < range.closes)
  if (fromLastNight !== undefined) {
    return { open: true, closes: clock(fromLastNight.closes) }
  }
  const current = week[day].find((range) => time >= range.opens && (endsNextDay(range) || time < range.closes))
  if (current !== undefined) {
    const allDayAndNight = current.opens === 0 && current.closes === MINUTES_PER_DAY && week.every(isAllDay)
    return { open: true, closes: allDayAndNight ? null : clock(current.closes) }
  }
  return { open: false, next: nextOpening(week, day, time) }
}

function isAllDay(ranges: Minutes[]): boolean {
  return ranges.some((range) => range.opens === 0 && range.closes === MINUTES_PER_DAY)
}

// The next range to open: later today, then on the following days.
function nextOpening(week: Minutes[][], today: number, time: number): NextOpening | null {
  for (let inDays = 0; inDays < DAYS_PER_WEEK; inDays++) {
    const day = (today + inDays) % DAYS_PER_WEEK
    const next = week[day].find((range) => inDays > 0 || range.opens > time)
    if (next !== undefined) {
      return { inDays, day, opens: clock(next.opens) }
    }
  }
  return null
}

function clock(total: number): string {
  const wrapped = total % MINUTES_PER_DAY
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`
}

/** "09:00" written the way the user reads hours: "09:00" in French, "9:00 AM" in English. */
export function formatClock(time: string, locale: string): string {
  const total = minutes(time) % MINUTES_PER_DAY
  const date = new Date(Date.UTC(2024, 0, 1, Math.floor(total / 60), total % 60))
  // Two digits on a 24-hour clock, as timetables print it ("09:00"), but "9:00 AM" on a 12-hour one.
  const { hourCycle } = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions()
  const hour = hourCycle === 'h23' || hourCycle === 'h24' ? '2-digit' : 'numeric'
  return new Intl.DateTimeFormat(locale, { hour, minute: '2-digit', timeZone: 'UTC' }).format(date)
}

/** The ranges of a day, written out: "12:00–14:30, 19:00–23:00"; empty when closed. */
export function formatRanges(ranges: TimeRange[], locale: string): string {
  return ranges.map((range) => `${formatClock(range.opens, locale)}–${formatClock(range.closes, locale)}`).join(', ')
}

/**
 * The name of a day, Monday being 0, in the user's language: capitalized to head a line ("Lundi"), or as written in a
 * sentence ("lundi", "Monday").
 */
export function dayName(day: number, locale: string, { capitalized = true, short = false } = {}): string {
  const date = new Date(SOME_MONDAY + day * MILLISECONDS_PER_DAY)
  const name = new Intl.DateTimeFormat(locale, { weekday: short ? 'short' : 'long', timeZone: 'UTC' }).format(date)
  return capitalized ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) : name
}

/** "October 2026": the month of a day ("2026-10-02"), in `locale`; the day as given when it cannot be read. */
export function formatMonth(day: string, locale: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) {
    return day
  }
  // UTC: a day has no time zone, and the user's own could move it to the month before.
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
}
