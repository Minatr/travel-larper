import {
  ArrowDownAZ,
  ArrowUpDown,
  ChevronLeft,
  Crosshair,
  ListOrdered,
  LoaderCircle,
  LocateFixed,
  MapPin,
  Search,
  type LucideIcon,
} from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PlaceSortControls } from '../hooks/usePlaceSort.ts'
import { PLACE_SORTS, type PlaceSort, sortPlaces, sortsByDistance } from '../lib/placeSort.ts'
import { PILL } from '../lib/panelPopup.ts'
import { searchable } from '../lib/placeSearch.ts'
import { isPhoneWidth } from '../lib/screen.ts'
import { cn } from '../lib/utils.ts'
import type { Place } from '../models/place.ts'
import { PanelMenu } from './PanelPopup.tsx'
import { PlaceDot } from './PlaceIcon.tsx'

// Each order's icon, in the menu.
const ICONS = {
  default: ListOrdered,
  name: ArrowDownAZ,
  nearMe: LocateFixed,
  nearPoint: Crosshair,
  nearPlace: MapPin,
} as const satisfies Record<PlaceSort, LucideIcon>

// The button's word for each order, short: the menu says it in full.
const BUTTON_LABEL = {
  default: 'places.sort.open',
  name: 'places.sort.byName',
  nearMe: 'places.sort.nearest',
  nearPoint: 'places.sort.nearest',
  nearPlace: 'places.sort.nearest',
} as const satisfies Record<PlaceSort, string>

// A choice in the menu: the one chosen in turquoise; long names go on several lines rather than being cut.
const CHOICE =
  'flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.8125rem] leading-snug font-semibold hover:bg-card-foreground/8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-checked:bg-selection aria-checked:text-selection-foreground sm:min-h-9'

/**
 * "Sort", opening the orders of the list of places as a {@link PanelMenu}: the one chosen in turquoise, closed once
 * one is chosen. "Nearest to a place" first asks which, among `places` by name; sorted around one (`around`), it says
 * which. The button says the order once another than the default. `children`, the buttons after it on the row: on a
 * computer, the menu opens past them, off the list.
 */
export function PlaceSortMenu({
  controls,
  places,
  around,
  children,
}: {
  controls: PlaceSortControls
  places: readonly Place[]
  around: Place | null
  children: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const [choosingPlace, setChoosingPlace] = useState(false)
  const [query, setQuery] = useState('')
  const wanted = searchable(query.trim())
  const choices = sortPlaces(places, 'name', null, i18n.language).filter(({ name }) =>
    searchable(name).includes(wanted),
  )
  const label = (sort: PlaceSort) =>
    sort === 'nearPlace' && around !== null
      ? t('places.sort.around', { name: around.name })
      : t(`places.sort.option.${sort}`)
  const close = () => {
    setOpen(false)
    setChoosingPlace(false)
    setQuery('')
  }
  return (
    <PanelMenu
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      title={t(choosingPlace ? 'places.sort.pickPlace' : 'places.sort.title')}
      action={
        choosingPlace && (
          <button
            type="button"
            onClick={() => {
              setChoosingPlace(false)
              setQuery('')
            }}
            className="flex items-center gap-0.5 text-[0.8125rem] font-semibold underline underline-offset-2"
          >
            <ChevronLeft aria-hidden className="size-4" />
            {t('places.sort.back')}
          </button>
        )
      }
      widthClassName="w-64"
      after={children}
      trigger={
        <button
          type="button"
          className={cn(PILL, 'data-[state=open]:bg-card-foreground/8')}
          aria-label={t('places.sort.label', { order: label(controls.sort) })}
        >
          <ArrowUpDown aria-hidden className="size-4" />
          {t(BUTTON_LABEL[controls.sort])}
        </button>
      }
    >
      {choosingPlace ? (
        <>
          <label className="mb-2 flex min-h-10 items-center gap-2 rounded-[10px] bg-field px-3 ring-1 ring-card-foreground/20 focus-within:ring-2 focus-within:ring-ring">
            <Search aria-hidden className="size-4 shrink-0 text-card-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              // On a computer only: on a phone, the keyboard would cover the list at once.
              autoFocus={!isPhoneWidth()}
              placeholder={t('places.sort.searchPlaceholder')}
              aria-label={t('places.sort.searchLabel')}
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-card-muted-foreground sm:text-sm"
            />
          </label>
          {choices.length === 0 && (
            <p className="px-1 py-2 text-[0.8125rem] text-card-muted-foreground">{t('places.sort.noPlaceFound')}</p>
          )}
          <div
            role="radiogroup"
            aria-label={t('places.sort.pickPlace')}
            className="scrollbar-paper -mr-1.5 flex max-h-[min(20rem,45dvh)] flex-col gap-1 overflow-y-auto pr-1.5"
          >
            {choices.map((place) => (
              <button
                key={place.id}
                type="button"
                role="radio"
                aria-checked={place.id === around?.id}
                onClick={() => {
                  close()
                  controls.around(place.id)
                }}
                className={CHOICE}
              >
                <PlaceDot category={place.category} small />
                {place.name}
              </button>
            ))}
          </div>
        </>
      ) : (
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
                  if (sort === 'nearPlace') {
                    setChoosingPlace(true)
                  } else {
                    close()
                    controls.choose(sort)
                  }
                }}
                className={CHOICE}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                {label(sort)}
              </button>
            )
          })}
        </div>
      )}
    </PanelMenu>
  )
}

/**
 * Under the buttons, while the places are sorted by distance: where from (the place `around`, sorted around it), and
 * the way to change it; or that the position is being looked for, or unavailable, with a point to pick instead.
 */
export function PlaceSortOrigin({ controls, around }: { controls: PlaceSortControls; around: Place | null }) {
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
  if (sort === 'nearPlace') {
    return (
      around !== null && (
        <Line icon={<MapPin aria-hidden className="size-3.5" />}>
          {t('places.sort.around', { name: around.name })} ·{' '}
          <LineButton onClick={controls.clear}>{t('places.sort.clear')}</LineButton>
        </Line>
      )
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
