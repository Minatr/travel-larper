import { useTranslation } from 'react-i18next'

import { barSegments, type Outcome, ringSegments, totalRequests } from '../lib/apiOutcomes.ts'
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

/**
 * The requests of each slice of the period, one bar per slice from the oldest, stacked by outcome; `labels` names both
 * ends of the time axis. Stretched to the width it is given, `height` pixels high.
 */
export function UsageBars({
  slices,
  height,
  labels,
}: {
  slices: ApiCallCounts[]
  height: number
  labels: [string, string]
}) {
  const highest = Math.max(1, ...slices.map(totalRequests))
  const barWidth = BARS_WIDTH / Math.max(1, slices.length)

  return (
    <div>
      <svg
        viewBox={`0 0 ${BARS_WIDTH} ${height}`}
        preserveAspectRatio="none"
        aria-hidden
        className="block w-full"
        style={{ height }}
      >
        {slices.map((slice, index) => {
          const segments = barSegments(slice, highest, height)
          const x = index * barWidth + barWidth * 0.14
          // A slice without any request still shows, as a stub on the baseline: an empty hour, not a gap.
          if (segments.length === 0) {
            return (
              <rect
                key={index}
                x={x}
                y={height - EMPTY_SLICE_HEIGHT}
                width={barWidth * 0.72}
                height={EMPTY_SLICE_HEIGHT}
                className="fill-card-foreground/15"
              />
            )
          }
          return segments.map((segment) => (
            <rect
              key={`${index}-${segment.outcome}`}
              x={x}
              y={segment.top}
              width={barWidth * 0.72}
              height={segment.height}
              className={FILLS[segment.outcome]}
            />
          ))
        })}
      </svg>
      <div className="flex justify-between pt-1 text-xs text-card-muted-foreground">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </div>
  )
}
