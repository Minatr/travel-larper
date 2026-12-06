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

/** A share as a whole percentage; a share above zero never reads 0 %, but "< 1". */
export function percent(part: number, whole: number): string {
  if (whole === 0 || part === 0) {
    return '0'
  }
  const share = (part / whole) * 100
  return share < 1 ? '< 1' : String(Math.round(share))
}
