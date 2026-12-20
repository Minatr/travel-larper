import { SlidersHorizontal, Star } from 'lucide-react'
import { Popover } from 'radix-ui'
import type { CSSProperties, SVGProps } from 'react'
import { useTranslation } from 'react-i18next'

import type { PlaceFilterControls } from '../hooks/usePlaceFilters.ts'
import { PAPER_CARD, PRINTED_LABEL } from '../lib/paperStyles.ts'
import { usedCategories } from '../lib/placeCategories.ts'
import { isPhoneWidth } from '../lib/screen.ts'
import { cn } from '../lib/utils.ts'
import type { Place } from '../models/place.ts'
import { PlaceDot } from './PlaceIcon.tsx'

// A filter to tick, and the button opening them: turquoise once on (the selection's color).
const CHIP =
  'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full border border-card-foreground/25 px-3 text-[0.8125rem] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const ACTIVE = 'border-selection bg-selection text-selection-foreground'
const PRESSED = 'aria-pressed:border-selection aria-pressed:bg-selection aria-pressed:text-selection-foreground'
// The two status filters share the width; their labels may wrap, kept tight and clear of the edge.
const STATUS = 'flex-1 px-3 py-1.5 text-center leading-tight'

// The pointer from the filters to the button.
const POINTER_WIDTH_PX = 18
const POINTER_HEIGHT_PX = 9
// On a computer, from the button past the panel's 14px padding to 12px over the map, less the pointer it adds.
const BESIDE_PANEL_OFFSET_PX = 14 + 12 - POINTER_HEIGHT_PX
// On a phone, above the button.
const ABOVE_BUTTON_OFFSET_PX = 2

/**
 * "Filter", opening the filters beside the panel on a computer (above the list on a phone), so the places they filter
 * stay in sight, with a pointer to the button: a chip per category used in the country, all shown and wrapping; under
 * a dotted line, "to do absolutely" and, with places visited, "hide the visited ones". "Clear" has its place kept in
 * the header, so ticking a first filter moves nothing. The button turns turquoise with the filters on.
 */
export function PlaceFiltersMenu({ places, controls }: { places: readonly Place[]; controls: PlaceFilterControls }) {
  const { t } = useTranslation()
  const { filters } = controls
  const anyVisited = places.some((place) => place.visited)
  const phone = isPhoneWidth()
  const activeCount = filters.categories.length + Number(filters.mustDo) + Number(filters.hideVisited)
  return (
    <Popover.Root>
      <Popover.Trigger
        className={cn(CHIP, 'data-[state=open]:bg-card-foreground/8', activeCount > 0 && ACTIVE)}
        aria-label={activeCount > 0 ? t('places.filters.openActive', { count: activeCount }) : undefined}
      >
        <SlidersHorizontal aria-hidden className="size-4" />
        {t('places.filters.open')}
        {activeCount > 0 && <span aria-hidden>· {activeCount}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          role="group"
          aria-label={t('places.filters.label')}
          side={phone ? 'top' : 'right'}
          align={phone ? 'end' : 'start'}
          sideOffset={phone ? ABOVE_BUTTON_OFFSET_PX : BESIDE_PANEL_OFFSET_PX}
          collisionPadding={8}
          className="tag-appear z-50 w-[min(18rem,calc(100vw-1rem))] rounded-xl bg-card p-3 text-card-foreground shadow-2xl"
        >
          <div className="mb-2 flex min-h-6 items-center justify-between">
            <span aria-hidden className={PRINTED_LABEL}>
              {t('places.filters.title')}
            </span>
            {/* Kept in place while hidden: the first filter ticked moves nothing. */}
            <button
              type="button"
              onClick={controls.clear}
              tabIndex={activeCount > 0 ? undefined : -1}
              aria-hidden={activeCount > 0 ? undefined : true}
              className={cn(
                'text-[0.8125rem] font-semibold underline underline-offset-2',
                activeCount === 0 && 'invisible',
              )}
            >
              {t('places.filters.clear')}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {usedCategories(places).map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={filters.categories.includes(category)}
                onClick={() => controls.toggleCategory(category)}
                className={cn(CHIP, PRESSED)}
              >
                <PlaceDot category={category} small />
                {t(`places.category.${category}`)}
              </button>
            ))}
          </div>
          <div className="mt-2.5 flex gap-1.5 border-t border-dashed border-card-foreground/20 pt-2.5">
            <button
              type="button"
              aria-pressed={filters.mustDo}
              onClick={controls.toggleMustDo}
              className={cn(CHIP, PRESSED, STATUS)}
            >
              <Star aria-hidden className={cn('size-4 shrink-0', filters.mustDo && 'fill-current')} />
              {t('places.filters.mustDo')}
            </button>
            {anyVisited && (
              <button
                type="button"
                aria-pressed={filters.hideVisited}
                onClick={controls.toggleHideVisited}
                className={cn(CHIP, PRESSED, STATUS)}
              >
                <EyeStrike struck={filters.hideVisited} />
                {t('places.filters.hideVisited')}
              </button>
            )}
          </div>
          <Popover.Arrow asChild width={POINTER_WIDTH_PX} height={POINTER_HEIGHT_PX}>
            <Pointer />
          </Popover.Arrow>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

// Radix's pointer, its base drawn 2 units into the card: drawn edge to edge, a hairline of map showed between them.
function Pointer(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 30 10" preserveAspectRatio="none" className="overflow-visible fill-card">
      <polygon points="0,-2 30,-2 15,10" />
    </svg>
  )
}

// An eye, struck through in a short stroke once the visited places are hidden: Lucide's eye, its slash drawn here.
function EyeStrike({ struck }: { struck: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className="size-4"
    >
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
      <path
        d="m3 3 18 18"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={struck ? 0 : 1}
        className="transition-[stroke-dashoffset] duration-200 ease-out motion-reduce:transition-none"
      />
    </svg>
  )
}

/**
 * "Filters on · 3 places of 7 · Clear", over the map while a filter is on: the pins hidden are not forgotten, and come
 * back in one tap. Centered on the screen: at the bottom on a computer, above the distant territories' drawer
 * (`liftPx` high, 0 without it); under the search bar on a phone, whose bottom is the panel's drawer.
 */
export function PlaceFiltersTag({
  shown,
  total,
  liftPx,
  onClear,
}: {
  shown: number
  total: number
  liftPx: number
  onClear: () => void
}) {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      style={{ '--filters-tag-lift': `${liftPx}px` } as CSSProperties}
      className={cn(
        PAPER_CARD,
        'absolute top-[calc(4.5rem+env(safe-area-inset-top,0px))] left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full py-1 pr-1 pl-3.5 text-[0.8125rem] whitespace-nowrap shadow-xl sm:top-auto sm:bottom-[calc(1rem+var(--filters-tag-lift))] sm:transition-[bottom] sm:duration-300 sm:ease-out motion-reduce:transition-none',
      )}
    >
      <span className="font-semibold">{t('places.filters.active')}</span>
      <span aria-hidden>·</span>
      <span>{t('places.filters.count', { count: shown, total })}</span>
      <span aria-hidden>·</span>
      <button
        type="button"
        onClick={onClear}
        className="min-h-8 rounded-full px-2 font-semibold underline underline-offset-2"
      >
        {t('places.filters.clear')}
      </button>
    </div>
  )
}
