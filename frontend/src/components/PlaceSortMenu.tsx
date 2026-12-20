import {
  ArrowDownAZ,
  ArrowUpDown,
  Crosshair,
  ListOrdered,
  LoaderCircle,
  LocateFixed,
  type LucideIcon,
} from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PlaceSortControls } from '../hooks/usePlaceSort.ts'
import { PLACE_SORTS, type PlaceSort, sortsByDistance } from '../lib/placeSort.ts'
import { PILL } from '../lib/panelPopup.ts'
import { cn } from '../lib/utils.ts'
import { PanelMenu } from './PanelPopup.tsx'

// Each order's icon, in the menu.
const ICONS = {
  default: ListOrdered,
  name: ArrowDownAZ,
  nearMe: LocateFixed,
  nearPoint: Crosshair,
} as const satisfies Record<PlaceSort, LucideIcon>

// The button's word for each order, short: the menu says it in full.
const BUTTON_LABEL = {
  default: 'places.sort.open',
  name: 'places.sort.byName',
  nearMe: 'places.sort.nearest',
  nearPoint: 'places.sort.nearest',
} as const satisfies Record<PlaceSort, string>

/**
 * "Sort", opening the orders of the list of places as a {@link PanelMenu}: the one chosen in turquoise, closed once
 * one is chosen. The button says the order once another than the default. `children`, the buttons after it on the
 * row: on a computer, the menu opens past them, off the list.
 */
export function PlaceSortMenu({ controls, children }: { controls: PlaceSortControls; children: ReactNode }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <PanelMenu
      open={open}
      onOpenChange={setOpen}
      title={t('places.sort.title')}
      widthClassName="w-64"
      after={children}
      trigger={
        <button
          type="button"
          className={cn(PILL, 'data-[state=open]:bg-card-foreground/8')}
          aria-label={t('places.sort.label', { order: t(`places.sort.option.${controls.sort}`) })}
        >
          <ArrowUpDown aria-hidden className="size-4" />
          {t(BUTTON_LABEL[controls.sort])}
        </button>
      }
    >
      <div role="radiogroup" aria-label={t('places.sort.open')} className="flex flex-col gap-1">
        {PLACE_SORTS.map((sort) => {
          const Icon = ICONS[sort]
          return (
            <button
              key={sort}
              type="button"
              role="radio"
              aria-checked={controls.sort === sort}
              onClick={() => {
                setOpen(false)
                controls.choose(sort)
              }}
              className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 text-left text-[0.8125rem] font-semibold hover:bg-card-foreground/8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-checked:bg-selection aria-checked:text-selection-foreground sm:min-h-9"
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              {t(`places.sort.option.${sort}`)}
            </button>
          )
        })}
      </div>
    </PanelMenu>
  )
}

/**
 * Under the buttons, while the places are sorted by distance: where from, and the way to change it; or that the
 * position is being looked for, or unavailable, with a point to pick on the map instead.
 */
export function PlaceSortOrigin({ controls }: { controls: PlaceSortControls }) {
  const { t } = useTranslation()
  const { sort, origin, status } = controls
  if (status === 'locating') {
    return (
      <Line icon={<LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />}>
        {t('places.sort.locating')}
      </Line>
    )
  }
  if (status === 'unavailable') {
    return (
      <Line icon={<LocateFixed aria-hidden className="size-3.5" />}>
        {t('places.sort.unavailable')}{' '}
        <LineButton onClick={controls.pickPoint}>{t('places.sort.pickInstead')}</LineButton>
      </Line>
    )
  }
  if (!sortsByDistance(sort) || origin === null) {
    return null
  }
  return sort === 'nearMe' ? (
    <Line icon={<LocateFixed aria-hidden className="size-3.5" />}>{t('places.sort.fromMe')}</Line>
  ) : (
    <Line icon={<Crosshair aria-hidden className="size-3.5" />}>
      {t('places.sort.fromPoint')} ·{' '}
      <LineButton onClick={controls.pickPoint}>{t('places.sort.changePoint')}</LineButton>
    </Line>
  )
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-1.5 pt-1.5 text-xs text-card-muted-foreground">
      {icon}
      <span>{children}</span>
    </p>
  )
}

function LineButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="font-semibold text-card-foreground underline underline-offset-2">
      {children}
    </button>
  )
}
