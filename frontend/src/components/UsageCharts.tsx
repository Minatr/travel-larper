import { type PointerEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { barSegments, type Outcome, OUTCOMES, ringSegments, totalRequests } from '../lib/apiOutcomes.ts'
import { cn } from '../lib/utils.ts'
import type { ApiCallCounts } from '../models/admin.ts'

// Black for the real calls, faded paper for our cache, the ink when the service slowed us, red when it failed. Neither
// the turquoise (selection) nor anything clickable.
const FILLS: Record<Outcome, string> = {
  ok: 'fill-card-foreground',
  cacheHit: 'fill-card-muted-foreground/45',
  rateLimited: 'fill-ink',
  failed: 'fill-destructive',
}
const STROKES: Record<Outcome, string> = {
  ok: 'stroke-card-foreground',
  cacheHit: 'stroke-card-muted-foreground/45',
  rateLimited: 'stroke-ink',
  failed: 'stroke-destructive',
}
const SWATCHES: Record<Outcome, string> = {
  ok: 'bg-card-foreground',
  cacheHit: 'bg-card-muted-foreground/45',
  rateLimited: 'bg-ink',
  failed: 'bg-destructive',
}

/** The small square of an outcome's color, before its name. */
export function OutcomeSwatch({ outcome, className }: { outcome: Outcome; className?: string }) {
  return <span aria-hidden className={cn('size-3 shrink-0 rounded-[3px]', SWATCHES[outcome], className)} />
}

const DONUT_SIZE = 132
const DONUT_RADIUS = 52
const DONUT_WIDTH = 16

/** The requests by outcome around a ring, their total in the middle. Decorative: the legend beside says the same. */
export function UsageDonut({ counts, className }: { counts: ApiCallCounts; className?: string }) {
  const { t, i18n } = useTranslation()
  const total = totalRequests(counts)
  const circumference = 2 * Math.PI * DONUT_RADIUS
  const center = DONUT_SIZE / 2

  return (
    <svg viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`} aria-hidden className={cn('size-33 shrink-0', className)}>
      <circle
        cx={center}
        cy={center}
        r={DONUT_RADIUS}
        fill="none"
        strokeWidth={DONUT_WIDTH}
        className="stroke-card-foreground/8"
      />
      {ringSegments(counts, circumference).map(({ outcome, length, offset }) => (
        <circle
          key={outcome}
          cx={center}
          cy={center}
          r={DONUT_RADIUS}
          fill="none"
          strokeWidth={DONUT_WIDTH}
          strokeDasharray={`${length} ${circumference}`}
          strokeDashoffset={-offset}
          transform={`rotate(-90 ${center} ${center})`}
          className={STROKES[outcome]}
        />
      ))}
      <text
        x={center}
        y={center + 2}
        textAnchor="middle"
        className="fill-card-foreground font-display text-[26px] font-extrabold [font-stretch:75%]"
      >
        {total.toLocaleString(i18n.language)}
      </text>
      <text
        x={center}
        y={center + 18}
        textAnchor="middle"
        className="fill-card-muted-foreground text-[9.5px] font-semibold"
      >
        {t('admin.api.requests')}
      </text>
    </svg>
  )
}

const BARS_WIDTH = 1000
// Height of the stub of an empty slice, in pixels (the bars' height is in pixels too).
const EMPTY_SLICE_HEIGHT = 3

// Beyond these shares of the axis, the slice's card is held against the side instead of centered on its bar.
const CARD_EDGE_SHARE = 0.2

/**
 * The requests of each slice of the period, one bar per slice from the oldest, stacked by outcome; `labels` names both
 * ends of the time axis. Pointing at a bar (or tapping it) shows when its slice was and its requests, `sliceLabel`
 * naming the slice. Stretched to the width it is given, `height` pixels high.
 */
export function UsageBars({
  slices,
  height,
  labels,
  sliceLabel,
}: {
  slices: ApiCallCounts[]
  height: number
  labels: [string, string]
  sliceLabel: (index: number) => string
}) {
  const [active, setActive] = useState<number | null>(null)
  const highest = Math.max(1, ...slices.map(totalRequests))
  const barWidth = BARS_WIDTH / Math.max(1, slices.length)

  // A mouse leaving the chart hides the card; a finger lifts at once, so its card stays until the next tap.
  const leave = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') {
      setActive(null)
    }
  }

  return (
    <div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${BARS_WIDTH} ${height}`}
          preserveAspectRatio="none"
          aria-hidden
          className="block w-full"
          style={{ height }}
          onPointerLeave={leave}
        >
          {active !== null && (
            <rect x={active * barWidth} y={0} width={barWidth} height={height} className="fill-card-foreground/6" />
          )}
          {slices.map((slice, index) => (
            <SliceBar
              key={index}
              slice={slice}
              x={index * barWidth}
              width={barWidth}
              highest={highest}
              height={height}
            />
          ))}
          {slices.map((_, index) => (
            // The whole column answers the pointer, not only the bar, which may be a few pixels high.
            <rect
              key={index}
              x={index * barWidth}
              y={0}
              width={barWidth}
              height={height}
              className="fill-transparent"
              onPointerEnter={(event) => event.pointerType === 'mouse' && setActive(index)}
              onPointerDown={(event) =>
                event.pointerType !== 'mouse' && setActive((current) => (current === index ? null : index))
              }
            />
          ))}
        </svg>
        {active !== null && slices[active] && (
          <SliceCard label={sliceLabel(active)} slice={slices[active]} position={(active + 0.5) / slices.length} />
        )}
      </div>
      <div className="flex justify-between pt-1 text-xs text-card-muted-foreground">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </div>
  )
}

function SliceBar({
  slice,
  x,
  width,
  highest,
  height,
}: {
  slice: ApiCallCounts
  x: number
  width: number
  highest: number
  height: number
}) {
  const segments = barSegments(slice, highest, height)
  const left = x + width * 0.14
  // A slice without any request still shows, as a stub on the baseline: an empty hour, not a gap.
  if (segments.length === 0) {
    return (
      <rect
        x={left}
        y={height - EMPTY_SLICE_HEIGHT}
        width={width * 0.72}
        height={EMPTY_SLICE_HEIGHT}
        className="fill-card-foreground/15"
      />
    )
  }
  return segments.map((segment) => (
    <rect
      key={segment.outcome}
      x={left}
      y={segment.top}
      width={width * 0.72}
      height={segment.height}
      className={FILLS[segment.outcome]}
    />
  ))
}

/** When a slice was and its requests by outcome, above its bar; `position` is the bar's share along the axis. */
function SliceCard({ label, slice, position }: { label: string; slice: ApiCallCounts; position: number }) {
  const { t, i18n } = useTranslation()
  const total = totalRequests(slice)
  const placement =
    position < CARD_EDGE_SHARE
      ? { left: 0 }
      : position > 1 - CARD_EDGE_SHARE
        ? { right: 0 }
        : { left: `${position * 100}%`, transform: 'translateX(-50%)' }

  return (
    // Hidden from screen readers like the bars it details: the legend and the totals beside say the same in words.
    <div
      aria-hidden
      style={placement}
      className="pointer-events-none absolute top-0 z-10 w-max max-w-64 rounded-lg border border-card-foreground/15 bg-card px-3 py-2 text-xs shadow-[0_8px_20px_rgb(0_0_0/0.18)]"
    >
      <p className="font-semibold">{label}</p>
      <p className="text-card-muted-foreground">
        {t('admin.api.sliceRequests', { count: total, formatted: total.toLocaleString(i18n.language) })}
      </p>
      {total > 0 && (
        <ul className="mt-1 space-y-0.5">
          {OUTCOMES.filter((outcome) => slice[outcome] > 0).map((outcome) => (
            <li key={outcome} className="flex items-center gap-1.5">
              <OutcomeSwatch outcome={outcome} className="size-2.5" />
              <span className="flex-1">{t(`admin.api.outcomes.${outcome}.label`)}</span>
              <b className="pl-2 tabular-nums">{slice[outcome].toLocaleString(i18n.language)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
