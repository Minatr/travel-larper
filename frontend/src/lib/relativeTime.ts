const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
]

/**
 * How long ago `date` was, in the largest whole unit and in `language`: "3 hours ago", "il y a 2 jours". Under a minute
 * counts as now.
 */
export function timeAgo(date: Date, now: Date, language: string): string {
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
  const elapsed = now.getTime() - date.getTime()
  for (const [unit, length] of UNITS) {
    if (elapsed >= length) {
      return format.format(-Math.floor(elapsed / length), unit)
    }
  }
  return format.format(0, 'second')
}
