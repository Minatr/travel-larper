import { ChevronDown, Clock, ExternalLink, Globe, NotebookText, Ticket, type LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { useMinuteClock } from '../hooks/useMinuteClock.ts'
import { categoryColor } from '../lib/placeCategories.ts'
import { formatPrice, isWebLink, websiteLabel } from '../lib/placeDetails.ts'
import { type OpeningStatus, dayName, formatClock, formatRanges, localTime, openingStatus } from '../lib/placeHours.ts'
import { cn } from '../lib/utils.ts'
import type { Place, PlaceHours } from '../models/place.ts'

/**
 * The details of a place's sheet, one line each with its icon in a round of the category's color: price, opening
 * hours, website and notes. A line shows only when it has something to say: no hours for a forest, where
 * OpenStreetMap knows none.
 */
export function PlaceDetails({ place }: { place: Place }) {
  const { t, i18n } = useTranslation()
  const website = place.website !== undefined && isWebLink(place.website) ? place.website : undefined
  const hours = hoursLine(place)
  const price = place.priceCents !== undefined && place.priceCurrency !== undefined
  if (!price && hours === null && website === undefined && place.notes === undefined) {
    return null
  }
  return (
    <ul style={{ '--cat': categoryColor(place.category) } as CSSProperties} aria-label={t('placeSheet.details')}>
      {price && (
        <Line icon={Ticket} label={t('placeSheet.price')}>
          {place.priceCents === 0 ? (
            <span className="font-semibold">{t('placeSheet.free')}</span>
          ) : (
            <>
              <span className="font-semibold">
                {formatPrice(place.priceCents ?? 0, place.priceCurrency ?? '', i18n.language)}
              </span>{' '}
              <span className="text-[0.8125rem] text-card-muted-foreground">{t('placeSheet.perPerson')}</span>
            </>
          )}
        </Line>
      )}
      {hours !== null && (
        <Line icon={Clock} label={t('placeSheet.hours')}>
          {hours}
        </Line>
      )}
      {website !== undefined && (
        <Line icon={Globe} label={t('placeSheet.website')}>
          <a
            href={website}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-center gap-1 font-semibold underline underline-offset-2"
          >
            <span className="truncate">{websiteLabel(website)}</span>
            <ExternalLink aria-hidden className="size-3.5 shrink-0" />
          </a>
        </Line>
      )}
      {place.notes !== undefined && (
        <Line icon={NotebookText} label={t('placeSheet.notes')}>
          <span className="whitespace-pre-line select-text [overflow-wrap:anywhere]">{place.notes}</span>
        </Line>
      )}
    </ul>
  )
}

// A detail: its icon in a round of the category's color (named for screen readers), then its value.
function Line({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 border-b border-card-foreground/12 py-2.5 text-[0.9375rem]">
      <span
        role="img"
        aria-label={label}
        className="grid size-[26px] shrink-0 place-items-center rounded-full bg-(--cat)/35 text-card-foreground"
      >
        <Icon aria-hidden className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">{children}</div>
    </li>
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

// Open or closed now, in the place's own time when its time zone is known; a click on the line unfolds the week.
function KnownHours({ hours, timeZone, manual }: { hours: PlaceHours; timeZone?: string; manual: boolean }) {
  const { t, i18n } = useTranslation()
  const now = useMinuteClock()
  const today = timeZone === undefined ? null : localTime(now, timeZone).day
  return (
    <details className="group">
      <summary className="-my-1 flex min-h-8 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          {timeZone === undefined ? t('placeSheet.week') : <StatusLine status={openingStatus(hours, timeZone, now)} />}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180" />
        <span className="sr-only">{t('placeSheet.week')}</span>
      </summary>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[0.8125rem]">
        {hours.days.map((ranges, day) => (
          <div key={day} className={cn('contents', day === today && 'font-semibold')}>
            <dt>{dayName(day, i18n.language)}</dt>
            <dd className="tabular-nums">{formatRanges(ranges, i18n.language) || t('placeSheet.closedDay')}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-[0.75rem] text-card-muted-foreground">
        {t(manual ? 'placeSheet.hoursByYou' : 'placeSheet.hoursFromOsm')}
      </p>
    </details>
  )
}

// "Open · closes at 23:00", "Closed · opens Tuesday at 12:00": open in the success green, closed in red.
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
    <>
      <span className={cn('font-semibold', status.open ? 'text-success' : 'text-destructive')}>
        {t(status.open ? 'placeSheet.open' : 'placeSheet.closed')}
      </span>
      {detail !== null && <span> · {detail}</span>}
    </>
  )
}
