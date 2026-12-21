import { ScanSearch, SlidersHorizontal, Star } from 'lucide-react'
import { Switch } from 'radix-ui'
import { type CSSProperties, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PlaceFilterControls } from '../hooks/usePlaceFilters.ts'
import { PAPER_CARD } from '../lib/paperStyles.ts'
import { usedCategories } from '../lib/placeCategories.ts'
import { filterPlaces } from '../lib/placeFilters.ts'
import { isPhoneWidth } from '../lib/screen.ts'
import { PILL, PILL_ON, PILL_PRESSED } from '../lib/panelPopup.ts'
import { cn } from '../lib/utils.ts'
import type { Place } from '../models/place.ts'
import { PanelMenu } from './PanelPopup.tsx'
import { PlaceDot } from './PlaceIcon.tsx'
import { Button } from './ui/button.tsx'

// The two status filters share the width; their labels may wrap, kept tight and clear of the edge.
const STATUS = 'flex-1 px-3 py-1.5 text-center leading-tight'

/**
 * "Filter", opening the filters as a {@link PanelMenu}: a chip per category used in the country, all shown and
 * wrapping; under a dotted line, "to do absolutely" and, with places visited, "hide the visited ones"; on a computer,
 * "only the area in sight", following the map as it moves (on a phone, the drawer leaves too little). "Clear" has its
 * place kept in the header, so ticking a first filter moves nothing. On a phone, where the list is hidden behind,
 * the button at the bottom says how many places are left. The button turns turquoise with the filters on.
 */
export function PlaceFiltersMenu({ places, controls }: { places: readonly Place[]; controls: PlaceFilterControls }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { filters } = controls
  const anyVisited = places.some((place) => place.visited)
  const activeCount =
    filters.categories.length + Number(filters.mustDo) + Number(filters.hideVisited) + Number(filters.visibleOnly)
  const shownCount = filterPlaces(places, filters, null, controls.area).length
  return (
    <PanelMenu
      open={open}
      onOpenChange={setOpen}
      title={t('places.filters.title')}
      widthClassName="w-[min(18rem,calc(100vw-1rem))]"
      trigger={
        <button
          type="button"
          className={cn(PILL, 'data-[state=open]:bg-card-foreground/8', activeCount > 0 && PILL_ON)}
          aria-label={activeCount > 0 ? t('places.filters.openActive', { count: activeCount }) : undefined}
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          {t('places.filters.open')}
          {activeCount > 0 && <span aria-hidden>· {activeCount}</span>}
        </button>
      }
      action={
        // Kept in place while hidden: the first filter ticked moves nothing.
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
      }
      footer={
        <Button className="min-h-11 w-full" onClick={() => setOpen(false)}>
          {shownCount === 0 ? t('places.filters.showNone') : t('places.filters.show', { count: shownCount })}
        </Button>
      }
    >
      <div role="group" aria-label={t('places.filters.label')}>
        <div className="flex flex-wrap gap-1.5">
          {usedCategories(places).map((category) => (
            <button
              key={category}
              type="button"
              aria-pressed={filters.categories.includes(category)}
              onClick={() => controls.toggleCategory(category)}
              className={cn(PILL, PILL_PRESSED)}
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
            className={cn(PILL, PILL_PRESSED, STATUS)}
          >
            <Star aria-hidden className={cn('size-4 shrink-0', filters.mustDo && 'fill-current')} />
            {t('places.filters.mustDo')}
          </button>
          {anyVisited && (
            <button
              type="button"
              aria-pressed={filters.hideVisited}
              onClick={controls.toggleHideVisited}
              className={cn(PILL, PILL_PRESSED, STATUS)}
            >
              <EyeStrike struck={filters.hideVisited} />
              {t('places.filters.hideVisited')}
            </button>
          )}
        </div>
        {!isPhoneWidth() && (
          <label className="mt-2.5 flex cursor-pointer items-center justify-between gap-3 border-t border-dashed border-card-foreground/20 pt-2.5 text-[0.8125rem] font-semibold">
            <span className="flex items-center gap-1.5">
              <ScanSearch aria-hidden className="size-4 shrink-0" />
              {t('places.filters.visibleOnly')}
            </span>
            <Switch.Root
              checked={filters.visibleOnly}
              onCheckedChange={controls.toggleVisibleOnly}
              className="relative h-5 w-9 shrink-0 rounded-full bg-card-foreground/25 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[state=checked]:bg-selection motion-reduce:transition-none"
            >
              <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-field shadow transition-transform data-[state=checked]:translate-x-[1.125rem] motion-reduce:transition-none" />
            </Switch.Root>
          </label>
        )}
      </div>
    </PanelMenu>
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
