import type { TFunction } from 'i18next'

import { type ApiUsagePeriod, isKnownApiService } from '../models/admin.ts'

/** The name of a service, or its raw name when the panel has no text for it yet. */
export function serviceName(t: TFunction, service: string): string {
  return isKnownApiService(service) ? t(`admin.api.services.${service}.name`) : service
}

/** What a service is for in the app, in a few words; empty when the panel has no text for it yet. */
export function serviceUse(t: TFunction, service: string): string {
  return isKnownApiService(service) ? t(`admin.api.services.${service}.what`) : ''
}

/** Both ends of the time axis of a period: 24 hours ago and now, or the date 30 days ago and today. */
export function axisLabels(t: TFunction, period: ApiUsagePeriod, now: Date, language: string): [string, string] {
  if (period === '24h') {
    return [t('admin.api.axis.dayStart'), t('admin.api.axis.now')]
  }
  const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  return [start.toLocaleDateString(language, { day: 'numeric', month: 'short' }), t('admin.api.axis.today')]
}

const HOUR_MS = 60 * 60 * 1000
// How long a slice of each period lasts: an hour for the last 24 hours, a day for the last 30 days.
const SLICE_MS: Record<ApiUsagePeriod, number> = { '24h': HOUR_MS, '30d': 24 * HOUR_MS }

/**
 * When the slice `index` of `count` covered, the last one ending `now`: hours for the last 24 hours, days and hours for
 * the last 30 days (the slices slide with the time, so a day runs from one hour to the same hour the next day).
 */
export function sliceRange(period: ApiUsagePeriod, index: number, count: number, now: Date, language: string): string {
  const end = now.getTime() - (count - 1 - index) * SLICE_MS[period]
  const options: Intl.DateTimeFormatOptions =
    period === '24h' ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: 'numeric' }
  return new Intl.DateTimeFormat(language, options).formatRange(end - SLICE_MS[period], end)
}

/** A share as a whole percentage; a share above zero never reads 0 %, but "< 1". */
export function percent(part: number, whole: number): string {
  if (whole === 0 || part === 0) {
    return '0'
  }
  const share = (part / whole) * 100
  return share < 1 ? '< 1' : String(Math.round(share))
}

/** A size in bytes, in the unit that keeps it short: "820 kB", "1.2 MB", "3.4 GB". */
export function formatBytes(bytes: number, language: string): string {
  const units = [
    ['gigabyte', 1e9],
    ['megabyte', 1e6],
    ['kilobyte', 1e3],
  ] as const
  const [unit, size] = units.find(([, size]) => bytes >= size) ?? ['byte', 1]
  return new Intl.NumberFormat(language, { style: 'unit', unit, maximumFractionDigits: 1 }).format(bytes / size)
}

// Share of the space allowed past which the panel warns the photos are nearly full.
const STORAGE_WARNING_SHARE = 0.8

/** How full the space allowed to the photos is: fine, past 80 %, or reached (new photos refused). */
export function storageLevel(used: number, limit: number): 'ok' | 'nearlyFull' | 'full' {
  if (used >= limit) {
    return 'full'
  }
  return used >= limit * STORAGE_WARNING_SHARE ? 'nearlyFull' : 'ok'
}
