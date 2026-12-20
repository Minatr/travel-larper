import { Plus, X } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  copyDay,
  dayError,
  firstOpenDay,
  MAX_RANGES_PER_DAY,
  normalizeClock,
  rangesToOpen,
  startingWeek,
} from '../lib/hoursGrid.ts'
import { OUTLINE_BUTTON, PRINTED_LABEL } from '../lib/paperStyles.ts'
import type { DraftFields } from '../lib/placeDraft.ts'
import { dayName } from '../lib/placeHours.ts'
import { cn } from '../lib/utils.ts'
import type { Place, TimeRange, Week } from '../models/place.ts'
import { Button } from './ui/button.tsx'

// The second range a day gets: an afternoon after a lunch break, to adjust.
const SECOND_RANGE: TimeRange = { opens: '14:00', closes: '18:00' }

// A time typed in the grid, five characters wide.
const TIME_FIELD =
  'h-9 w-[4.25rem] rounded-md bg-field px-2 text-center text-base tabular-nums text-card-foreground pointer-fine:text-sm shadow-[inset_0_0_0_1.5px_rgb(23_25_30/0.18)] focus-visible:shadow-[inset_0_0_0_2px_var(--primary)] focus-visible:outline-none'

const ICON_BUTTON =
  'grid size-9 shrink-0 place-items-center rounded-md text-card-muted-foreground hover:text-card-foreground'

const TEXT_BUTTON = 'inline-flex min-h-9 items-center gap-1 text-[0.8125rem] font-semibold underline underline-offset-2'

/**
 * The hours of a place in its form: what is known, then a grid of the week to set them by hand, one day a line,
 * closed or with one or two ranges, starting from what is known (OpenStreetMap's, this season's). Hours set by hand
 * can go back to OpenStreetMap's, once confirmed. Saved with the place (usePlaceDraft).
 */
export function HoursFields({
  fields,
  onEdit,
  place,
}: {
  fields: DraftFields
  onEdit: (fields: Partial<DraftFields>) => void
  /** The place being changed; none while it is added. */
  place?: Place
}) {
  const { t } = useTranslation()
  const labelId = useId()
  const [open, setOpen] = useState(Array.isArray(fields.hours))
  const [confirming, setConfirming] = useState(false)
  const week = Array.isArray(fields.hours) ? fields.hours : startingWeek(place, new Date().getMonth() + 1)
  const setWeek = (next: Week) => onEdit({ hours: next })
  const manual = place?.hoursStatus === 'manual'
  const known = place?.hours !== undefined

  return (
    <div role="group" aria-labelledby={labelId} className="mt-3">
      <p id={labelId} className={PRINTED_LABEL}>
        {t('placeDraft.hours.title')}
        <span className="tracking-normal text-card-muted-foreground normal-case">
          {' '}
          · {t('placeDraft.form.optional')}
        </span>
      </p>
      {fields.hours === 'osm' ? (
        <p className="mt-1 text-[0.8125rem] text-card-muted-foreground">
          {t('placeDraft.hours.backToOsm')}{' '}
          <button type="button" onClick={() => onEdit({ hours: null })} className={TEXT_BUTTON}>
            {t('placeDraft.hours.undo')}
          </button>
        </p>
      ) : !open ? (
        <>
          <p className="mt-1 text-[0.8125rem] text-card-muted-foreground">{t(summaryKey(place))}</p>
          <button type="button" onClick={() => setOpen(true)} className={TEXT_BUTTON}>
            {t(known ? 'placeDraft.hours.edit' : 'placeDraft.hours.add')}
          </button>
        </>
      ) : (
        <>
          <ul className="mt-1">
            {week.map((ranges, day) => (
              <DayLine
                key={day}
                day={day}
                ranges={ranges}
                toOpen={rangesToOpen(week, day)}
                onChange={(next) => setWeek(week.map((each, index) => (index === day ? next : each)))}
              />
            ))}
          </ul>
          <CopyButton week={week} onCopy={setWeek} />
          {manual &&
            (confirming ? (
              <div
                role="group"
                aria-label={t('placeDraft.hours.confirmTitle')}
                className="mt-2 rounded-lg bg-card-foreground/6 p-3"
              >
                <p className="text-sm font-semibold">{t('placeDraft.hours.confirmTitle')}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className={OUTLINE_BUTTON}
                    onClick={() => setConfirming(false)}
                  >
                    {t('placeDraft.hours.cancel')}
                  </Button>
                  <Button
                    type="button"
                    className="min-h-11 flex-1"
                    onClick={() => {
                      setConfirming(false)
                      setOpen(false)
                      onEdit({ hours: 'osm' })
                    }}
                  >
                    {t('placeDraft.hours.replace')}
                  </Button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className={cn(TEXT_BUTTON, 'block')}>
                {t('placeDraft.hours.toOsm')}
              </button>
            ))}
        </>
      )}
    </div>
  )
}

// What the folded section says of the hours known.
function summaryKey(place: Place | undefined) {
  if (place === undefined) {
    return 'placeDraft.hours.later'
  }
  if (place.hoursStatus === 'manual') {
    return 'placeDraft.hours.byYou'
  }
  return place.hours === undefined ? 'placeDraft.hours.none' : 'placeDraft.hours.fromOsm'
}

// One line a day: ticked open with its ranges, the second under the first, each but the first removable (unticking
// closes the day); why it cannot be saved, under it. Narrow enough for a phone.
function DayLine({
  day,
  ranges,
  toOpen,
  onChange,
}: {
  day: number
  ranges: TimeRange[]
  /** The ranges it gets once ticked open. */
  toOpen: TimeRange[]
  onChange: (ranges: TimeRange[]) => void
}) {
  const { t, i18n } = useTranslation()
  const errorId = useId()
  const name = dayName(day, i18n.language)
  const error = dayError(ranges)
  const setRange = (index: number, change: Partial<TimeRange>) =>
    onChange(ranges.map((range, each) => (each === index ? { ...range, ...change } : range)))
  const describedBy = error === null ? undefined : errorId
  return (
    <li className="grid grid-cols-[4.25rem_1fr] items-start gap-x-2 border-b border-dashed border-card-foreground/15 py-1">
      <label className="flex min-h-9 items-center gap-1.5 text-[0.8125rem] font-semibold">
        <input
          type="checkbox"
          checked={ranges.length > 0}
          aria-label={t('placeDraft.hours.openOn', { day: name })}
          onChange={(event) => onChange(event.target.checked ? toOpen : [])}
          className="size-4 accent-(--primary)"
        />
        <span aria-hidden>{dayName(day, i18n.language, { short: true })}</span>
      </label>
      <div className="min-w-0">
        {ranges.length === 0 && (
          <p className="flex min-h-9 items-center text-[0.8125rem] text-card-muted-foreground">
            {t('placeDraft.hours.closed')}
          </p>
        )}
        {ranges.map((range, index) => (
          <div key={index} className="flex items-center gap-1 not-first:mt-1">
            <ClockField
              value={range.opens}
              label={t('placeDraft.hours.opensOn', { day: name })}
              describedBy={describedBy}
              onChange={(opens) => setRange(index, { opens })}
            />
            <span aria-hidden>–</span>
            <ClockField
              value={range.closes}
              label={t('placeDraft.hours.closesOn', { day: name })}
              describedBy={describedBy}
              onChange={(closes) => setRange(index, { closes })}
            />
            {index === 0 && ranges.length < MAX_RANGES_PER_DAY && (
              <button
                type="button"
                aria-label={t('placeDraft.hours.addRangeOn', { day: name })}
                title={t('placeDraft.hours.addRangeOn', { day: name })}
                onClick={() => onChange([...ranges, { ...SECOND_RANGE }])}
                className={ICON_BUTTON}
              >
                <Plus aria-hidden className="size-4" />
              </button>
            )}
            {index > 0 && (
              <button
                type="button"
                aria-label={t('placeDraft.hours.removeRange', { day: name })}
                title={t('placeDraft.hours.removeRange', { day: name })}
                onClick={() => onChange(ranges.filter((_, each) => each !== index))}
                className={ICON_BUTTON}
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>
        ))}
        {error !== null && (
          <p id={errorId} className="mt-0.5 text-[0.75rem] text-destructive">
            {t(`placeDraft.hours.error.${error}`)}
          </p>
        )}
      </div>
    </li>
  )
}

// A time typed on 24 hours, "14:30", the way the sheet shows them: the browser's own field would follow the system
// (2:00 PM) and be too wide for a phone. What is typed counts once it reads as a time ("930", "14h30").
function ClockField({
  value,
  label,
  describedBy,
  onChange,
}: {
  value: string
  label: string
  describedBy?: string
  onChange: (clock: string) => void
}) {
  const [text, setText] = useState(value)
  const [shown, setShown] = useState(value)
  // The value changed from outside (a day copied over the week): its text follows.
  if (shown !== value) {
    setShown(value)
    setText(value)
  }
  const unreadable = normalizeClock(text) === null
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      value={text}
      aria-label={label}
      aria-invalid={unreadable || describedBy !== undefined}
      aria-describedby={describedBy}
      onChange={(event) => {
        setText(event.target.value)
        const clock = normalizeClock(event.target.value)
        if (clock !== null && /^\d{2}:\d{2}$/.test(event.target.value.trim())) {
          onChange(clock)
        }
      }}
      onBlur={() => {
        const clock = normalizeClock(text)
        if (clock !== null) {
          setText(clock)
          onChange(clock)
        }
      }}
      className={cn(TIME_FIELD, unreadable && 'shadow-[inset_0_0_0_2px_var(--destructive)]')}
    />
  )
}

// Copies the first day open over the week: most places keep the same hours every day.
function CopyButton({ week, onCopy }: { week: Week; onCopy: (week: Week) => void }) {
  const { t, i18n } = useTranslation()
  const day = firstOpenDay(week)
  if (day === null) {
    return null
  }
  return (
    <button type="button" onClick={() => onCopy(copyDay(week, day))} className={cn(TEXT_BUTTON, 'mt-1 block')}>
      {t('placeDraft.hours.copy', { day: dayName(day, i18n.language, { capitalized: false }) })}
    </button>
  )
}
