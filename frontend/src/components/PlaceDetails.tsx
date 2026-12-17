import { ChevronDown, ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useMinuteClock } from '../hooks/useMinuteClock.ts'
import { PRINTED_LABEL } from '../lib/paperStyles.ts'
import { formatPrice, isWebLink, websiteLabel } from '../lib/placeDetails.ts'
import { type OpeningStatus, dayName, formatClock, formatRanges, localTime, openingStatus } from '../lib/placeHours.ts'
import { cn } from '../lib/utils.ts'
import type { Place, PlaceHours } from '../models/place.ts'

/**
 * The details of a place's sheet, printed like the country's facts: price, opening hours, website and notes. A line
 * shows only when it has something to say: no hours line for a forest, where OpenStreetMap knows none.
 */
export function PlaceDetails({ place }: { place: Place }) {
  const { t, i18n } = useTranslation()
  const website = place.website !== undefined && isWebLink(place.website) ? place.website : undefined
  const hours = hoursLine(place)
  if (place.priceCents === undefined && hours === null && website === undefined && place.notes === undefined) {
    return null
  }
  return (
    <dl className="mt-1 mb-3 grid grid-cols-[auto_1fr] items-baseline gap-x-3.5 gap-y-2.5">
      {place.priceCents !== undefined && place.priceCurrency !== undefined && (
        <>
          <dt className={PRINTED_LABEL}>{t('placeSheet.price')}</dt>
          <dd className="text-[0.9375rem] font-semibold">
            {place.priceCents === 0
              ? t('placeSheet.free')
              : formatPrice(place.priceCents, place.priceCurrency, i18n.language)}
            {place.priceCents > 0 && (
              <span className="ml-1.5 text-[0.8125rem] font-normal text-card-muted-foreground">
                {t('placeSheet.perPerson')}
              </span>
            )}
          </dd>
        </>
      )}
      {hours !== null && (
        <>
          <dt className={PRINTED_LABEL}>{t('placeSheet.hours')}</dt>
          <dd className="min-w-0 text-[0.9375rem]">{hours}</dd>
        </>
      )}
      {website !== undefined && (
        <>
          <dt className={PRINTED_LABEL}>{t('placeSheet.website')}</dt>
          <dd className="min-w-0">
            <a
              href={website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-1 text-[0.9375rem] font-semibold underline underline-offset-2"
            >
              <span className="truncate">{websiteLabel(website)}</span>
              <ExternalLink aria-hidden className="size-3.5 shrink-0" />
            </a>
          </dd>
        </>
      )}
      {place.notes !== undefined && (
        <>
          <dt className={PRINTED_LABEL}>{t('placeSheet.notes')}</dt>
          <dd className="min-w-0 text-[0.9375rem] whitespace-pre-line select-text [overflow-wrap:anywhere]">
            {place.notes}
          </dd>
        </>
      )}
    </dl>
  )
}

// What the hours line shows, or null when it has nothing to say (never looked up, or none in OpenStreetMap).
function hoursLine(place: Place) {
  if (place.hoursStatus === 'unreadable') {
    return <UnreadableHours />
  }
  if (place.hours !== undefined && (place.hoursStatus === 'found' || place.hoursStatus === 'manual')) {
    return <KnownHours hours={place.hours} timeZone={place.timeZone} manual={place.hoursStatus === 'manual'} />
  }
  return null
}

function UnreadableHours() {
  const { t } = useTranslation()
  return <span className="text-[0.8125rem] text-card-muted-foreground">{t('placeSheet.hoursUnreadable')}</span>
}

// Today first, in the place's own time when its time zone is known; the whole week folded below.
function KnownHours({ hours, timeZone, manual }: { hours: PlaceHours; timeZone?: string; manual: boolean }) {
  const { t, i18n } = useTranslation()
  const now = useMinuteClock()
  const today = timeZone === undefined ? null : localTime(now, timeZone).day
  return (
    <>
      {timeZone !== undefined && <StatusLine status={openingStatus(hours, timeZone, now)} />}
      <details className="group">
        <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 text-[0.8125rem] font-semibold underline underline-offset-2 [&::-webkit-details-marker]:hidden">
          {t('placeSheet.week')}
          <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180" />
        </summary>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[0.8125rem]">
          {hours.days.map((ranges, day) => (
            <div key={day} className={cn('contents', day === today && 'font-semibold')}>
              <dt>{dayName(day, i18n.language)}</dt>
              <dd className="tabular-nums">{formatRanges(ranges, i18n.language) || t('placeSheet.closedDay')}</dd>
            </div>
          ))}
        </dl>
      </details>
      <p className="text-[0.75rem] text-card-muted-foreground">
        {t(manual ? 'placeSheet.hoursByYou' : 'placeSheet.hoursFromOsm')}
      </p>
    </>
  )
}

// "Open · closes at 23:00", "Closed · opens Tuesday at 12:00": the open state in the success green, closed in red.
function StatusLine({ status }: { status: OpeningStatus }) {
  const { t, i18n } = useTranslation()
  const time = (clock: string) => formatClock(clock, i18n.language)
  let detail: string | null = null
  if (status.open) {
    detail = status.closes === null ? t('placeSheet.allDay') : t('placeSheet.closesAt', { time: time(status.closes) })
  } else if (status.next !== null) {
    const { inDays, day, opens } = status.next
    if (inDays === 0) {
      detail = t('placeSheet.opensAt', { time: time(opens) })
    } else if (inDays === 1) {
      detail = t('placeSheet.opensTomorrow', { time: time(opens) })
    } else {
      detail = t('placeSheet.opensOn', { day: dayName(day, i18n.language, { capitalized: false }), time: time(opens) })
    }
  }
  return (
    <p className="font-semibold">
      <span className={status.open ? 'text-success' : 'text-destructive'}>
        {t(status.open ? 'placeSheet.open' : 'placeSheet.closed')}
      </span>
      {detail !== null && <span className="font-normal"> · {detail}</span>}
    </p>
  )
}
