import {
  Banknote,
  ChevronDown,
  Clock,
  CreditCard,
  ExternalLink,
  Globe,
  LoaderCircle,
  NotebookText,
  Phone,
  Ticket,
  type LucideIcon,
} from 'lucide-react'
import { type CSSProperties, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PlaceSheetControls } from '../hooks/usePlaceSheet.ts'
import { useMinuteClock } from '../hooks/useMinuteClock.ts'
import { categoryColor } from '../lib/placeCategories.ts'
import { formatPrice, isWebLink, phoneLink, websiteLabel } from '../lib/placeDetails.ts'
import {
  type OpeningStatus,
  dayName,
  formatClock,
  formatMonth,
  formatRanges,
  inSeason,
  localTime,
  monthAfter,
  monthName,
  openingStatus,
} from '../lib/placeHours.ts'
import { cn } from '../lib/utils.ts'
import type { PaymentMethod, Place, PlaceHours } from '../models/place.ts'

/** What the details need of the sheet: the lookup of the hours. */
type LookupControls = Pick<PlaceSheetControls, 'lookup' | 'lookUpHours'>

const PAYMENT_ICONS: Record<PaymentMethod, LucideIcon> = { card: CreditCard, cash: Banknote }

// A button within a line's text: black (an action), underlined, tall enough for a finger.
const TEXT_BUTTON = 'inline-flex min-h-8 items-center font-semibold text-card-foreground underline underline-offset-2'

/**
 * The details of a place's sheet, one line each with its icon in a round of the category's color: price and means of
 * payment, opening hours, website, phone and notes. A line shows only when it has something to say: no hours for a
 * forest, where OpenStreetMap knows none, unless just looked up. With `sheet`, hours never looked up can be.
 */
export function PlaceDetails({ place, sheet }: { place: Place; sheet?: LookupControls }) {
  const { t, i18n } = useTranslation()
  const website = place.website !== undefined && isWebLink(place.website) ? place.website : undefined
  const hours = hoursLine(place, sheet)
  const price = place.priceCents !== undefined && place.priceCurrency !== undefined
  const payment = place.paymentMethods.length > 0
  if (
    !price &&
    !payment &&
    hours === null &&
    website === undefined &&
    place.phone === undefined &&
    place.notes === undefined
  ) {
    return null
  }
  return (
    <ul style={{ '--cat': categoryColor(place.category) } as CSSProperties} aria-label={t('placeSheet.details')}>
      {(price || payment) && (
        <Line icon={Ticket} label={t('placeSheet.price')}>
          {/* The price on the left, the means of payment as tags on the right; below a price too long for both. */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            {price && place.priceCents === 0 && <span className="font-semibold">{t('placeSheet.free')}</span>}
            {price && place.priceCents !== 0 && (
              <span className="whitespace-nowrap">
                <span className="font-semibold">
                  {formatPrice(place.priceCents ?? 0, place.priceCurrency ?? '', i18n.language)}
                </span>{' '}
                <span className="text-[0.8125rem] text-card-muted-foreground">{t('placeSheet.perPersonShort')}</span>
              </span>
            )}
            {payment && <PaymentMethods methods={place.paymentMethods} />}
          </div>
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
      {place.phone !== undefined && (
        <Line icon={Phone} label={t('placeSheet.phone')}>
          <a href={phoneLink(place.phone)} className="font-semibold tabular-nums underline underline-offset-2">
            {place.phone}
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

// The means of payment as small tags with their icons, beside the price, or alone when no price is known.
function PaymentMethods({ methods }: { methods: PaymentMethod[] }) {
  const { t } = useTranslation()
  return (
    <ul aria-label={t('placeSheet.payment')} className="flex gap-1.5">
      {methods.map((method) => {
        const Icon = PAYMENT_ICONS[method]
        return (
          <li
            key={method}
            className="flex items-center gap-1 rounded-full border border-card-foreground/20 px-2 py-0.5 text-[0.75rem] leading-tight"
          >
            <Icon aria-hidden className="size-3.5" />
            {t(`placeSheet.paymentMethod.${method}`)}
          </li>
        )
      })}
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

// What the hours line shows, or null when it has nothing to say: none in OpenStreetMap, said once just after looking.
function hoursLine(place: Place, sheet?: LookupControls) {
  if (place.hoursStatus === 'unreadable') {
    return <UnreadableHours />
  }
  if (place.hours !== undefined && (place.hoursStatus === 'found' || place.hoursStatus === 'manual')) {
    return (
      <KnownHours
        hours={place.hours}
        timeZone={place.timeZone}
        manual={place.hoursStatus === 'manual'}
        checkedOn={place.hoursCheckedOn}
      />
    )
  }
  if (sheet === undefined) {
    return null
  }
  if (place.hoursStatus === 'missing') {
    return sheet.lookup === 'none' ? <MutedLine text="placeSheet.hoursNone" /> : null
  }
  return <HoursLookupLine place={place} sheet={sheet} />
}

// Hours never looked up (a failed lookup saves nothing): being looked up, or a button to.
function HoursLookupLine({ place, sheet }: { place: Place; sheet: LookupControls }) {
  const { t } = useTranslation()
  const lookUp = () => sheet.lookUpHours(place)
  switch (sheet.lookup) {
    case 'looking':
      return (
        <span role="status" className="flex items-center gap-1.5 text-[0.8125rem] text-card-muted-foreground">
          <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
          {t('placeSheet.hoursLooking')}
        </span>
      )
    case 'dailyLimit':
      return <MutedLine text="placeSheet.hoursDailyLimit" />
    case 'failed':
      return (
        <span className="text-[0.8125rem] text-card-muted-foreground">
          {t('placeSheet.hoursFailed')}{' '}
          <button type="button" onClick={lookUp} className={TEXT_BUTTON}>
            {t('placeSheet.retry')}
          </button>
        </span>
      )
    default:
      return (
        <button type="button" onClick={lookUp} className={cn(TEXT_BUTTON, '-my-1 text-[0.875rem]')}>
          {t('placeSheet.hoursLookUp')}
        </button>
      )
  }
}

function MutedLine({ text }: { text: 'placeSheet.hoursNone' | 'placeSheet.hoursDailyLimit' }) {
  const { t } = useTranslation()
  return <span className="text-[0.8125rem] text-card-muted-foreground">{t(text)}</span>
}

function UnreadableHours() {
  const { t } = useTranslation()
  return <span className="text-[0.8125rem] text-card-muted-foreground">{t('placeSheet.hoursUnreadable')}</span>
}

// Open or closed now, in the place's own time when its time zone is known; a click on the line unfolds the week. Hours
// that change with the months show this season's, say when the next starts, and unfold with a choice of season.
function KnownHours({
  hours,
  timeZone,
  manual,
  checkedOn,
}: {
  hours: PlaceHours
  timeZone?: string
  manual: boolean
  /** The day a mapper last checked them, "2026-10-02". */
  checkedOn?: string
}) {
  const { t, i18n } = useTranslation()
  const now = useMinuteClock()
  const local = timeZone === undefined ? null : localTime(now, timeZone)
  const seasons = hours.seasons ?? []
  const month = local?.month ?? now.getMonth() + 1
  const current = Math.max(
    0,
    seasons.findIndex((season) => inSeason(season, month)),
  )
  const [chosen, setChosen] = useState<number | null>(null)
  const shown = chosen ?? current
  const currentWeek = seasons[current]?.days ?? hours.days ?? []
  const shownWeek = seasons[shown]?.days ?? hours.days ?? []
  const season = seasons[current]
  return (
    <details className="group">
      <summary className="-my-1 flex min-h-8 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          {timeZone === undefined ? (
            t('placeSheet.week')
          ) : (
            <StatusLine status={openingStatus(currentWeek, timeZone, now)} />
          )}
          {season !== undefined && (
            <span className="block text-[0.75rem] text-card-muted-foreground">
              {t('placeSheet.seasonNow', {
                from: monthName(season.fromMonth, i18n.language),
                to: monthName(season.toMonth, i18n.language),
                next: monthName(monthAfter(season), i18n.language),
              })}
            </span>
          )}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180" />
        <span className="sr-only">{t('placeSheet.week')}</span>
      </summary>
      {seasons.length > 0 && (
        <div role="group" aria-label={t('placeSheet.seasons')} className="mt-2 flex flex-wrap gap-1.5">
          {seasons.map((each, index) => (
            <button
              key={each.fromMonth}
              type="button"
              aria-pressed={index === shown}
              onClick={() => setChosen(index)}
              className="min-h-8 rounded-full border border-card-foreground/20 px-3 text-[0.8125rem] font-semibold aria-pressed:border-selection aria-pressed:bg-selection aria-pressed:text-selection-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t('placeSheet.seasonRange', {
                from: monthName(each.fromMonth, i18n.language, { short: true }),
                to: monthName(each.toMonth, i18n.language, { short: true }),
              })}
            </button>
          ))}
        </div>
      )}
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[0.8125rem]">
        {shownWeek.map((ranges, day) => (
          <div key={day} className={cn('contents', shown === current && day === local?.day && 'font-semibold')}>
            <dt>{dayName(day, i18n.language)}</dt>
            <dd className="tabular-nums">{formatRanges(ranges, i18n.language) || t('placeSheet.closedDay')}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-[0.75rem] text-card-muted-foreground">
        {t(manual ? 'placeSheet.hoursByYou' : 'placeSheet.hoursFromOsm')}
        {!manual && checkedOn !== undefined && (
          <> · {t('placeSheet.hoursCheckedOn', { month: formatMonth(checkedOn, i18n.language) })}</>
        )}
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
