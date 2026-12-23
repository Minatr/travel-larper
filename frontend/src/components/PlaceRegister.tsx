import { ArrowRight, Check, ChevronLeft, ChevronRight, Search, SlidersHorizontal, Star } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useLayoutEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { useLibrary } from '../hooks/useLibrary.ts'
import { useMediaQuery } from '../hooks/useMediaQuery.ts'
import { countryName } from '../lib/countryName.ts'
import { PILL, PILL_ON, PILL_PRESSED } from '../lib/panelPopup.ts'
import { PAGE_OUTLINE_BUTTON } from '../lib/paperStyles.ts'
import { shownCategory, usedCategories } from '../lib/placeCategories.ts'
import {
  activeFilterCount,
  NO_REGISTER_FILTERS,
  paginate,
  type RegisterFilters,
  type RegisterLine,
  registerLines,
  type RegisterSort,
} from '../lib/placeRegister.ts'
import { cn } from '../lib/utils.ts'
import type { Place, PlaceCategory } from '../models/place.ts'
import { Flag } from './Flag.tsx'
import { PanelMenu } from './PanelPopup.tsx'
import { PlaceDot } from './PlaceIcon.tsx'
import { BookSpread, PageHeader } from './ProfileBook.tsx'

// Every line of the register has this height, so that a page holds a known number of them (h-9).
const LINE_PX = 36
// Lines per page before the pages are measured (and in tests, where nothing has a size).
const DEFAULT_LINES_PER_PAGE = 12
// The booklet shows two pages side by side from this width on (Tailwind's lg).
const TWO_PAGES_QUERY = '(min-width: 64rem)'
const SORTS: readonly RegisterSort[] = ['country', 'name', 'recent']

/**
 * The register of the profile's "Places" section: the whole library, searched, filtered and sorted, a line per place
 * with its box to tick it visited, and its name opening it on its country's map (after a confirmation). On a
 * computer the lines fill the left page, then the right one, and "Next page" turns the page like the booklet's tabs;
 * on a phone they follow one another on the single page.
 */
export function PlaceRegister() {
  const { t, i18n } = useTranslation()
  const { state, setVisited, retry } = useLibrary()
  const [filters, setFilters] = useState(NO_REGISTER_FILTERS)
  const [sort, setSort] = useState<RegisterSort>('country')
  const [spread, setSpread] = useState(0)
  const [turn, setTurn] = useState<'next' | 'previous' | null>(null)
  const [toggleFailed, setToggleFailed] = useState(false)
  const twoPages = useMediaQuery(TWO_PAGES_QUERY)
  const [leftCapacity, leftRef] = useLineCapacity()
  const [rightCapacity, rightRef] = useLineCapacity()

  const places = useMemo(() => (state.kind === 'ready' ? state.places : []), [state])
  const lines = useMemo(
    () => registerLines(places, filters, sort, (code) => countryName(code, i18n.language), i18n.language),
    [places, filters, sort, i18n.language],
  )
  const pages = twoPages ? paginate(lines, (index) => (index % 2 === 0 ? leftCapacity : rightCapacity)) : [lines]
  const lastSpread = Math.ceil(pages.length / 2) - 1
  const current = Math.min(spread, lastSpread)
  const leftLines = pages[current * 2] ?? []
  const rightLines = pages[current * 2 + 1] ?? []

  // Searching, filtering or sorting starts the register again on its first pages.
  function narrow(next: RegisterFilters) {
    setFilters(next)
    setSpread(0)
    setTurn(null)
  }
  function turnPage(step: 1 | -1) {
    setTurn(step > 0 ? 'next' : 'previous')
    setSpread(current + step)
  }
  async function toggle(place: Place) {
    setToggleFailed(!(await setVisited(place, !place.visited)))
  }

  const visited = places.filter((place) => place.visited).length
  const list = (ref: (element: HTMLUListElement | null) => void, shown: RegisterLine[]) => (
    <ul ref={ref} className="min-h-0 flex-1 overflow-hidden">
      {shown.map((line) =>
        line.kind === 'country' ? (
          <li
            key={`${line.code}-${String(line.continued)}`}
            className="tag-title flex h-9 items-end pb-1 text-[0.8125rem] tracking-wide text-ink"
          >
            {line.continued
              ? t('profile.places.continued', { country: countryName(line.code, i18n.language) })
              : `${countryName(line.code, i18n.language)} · ${String(line.count)}`}
          </li>
        ) : (
          <PlaceLine key={line.place.id} place={line.place} onToggle={() => void toggle(line.place)} />
        ),
      )}
    </ul>
  )

  return (
    <div
      key={current}
      className={cn('lg:h-full', turn === 'next' && 'page-turn-next', turn === 'previous' && 'page-turn-previous')}
    >
      <BookSpread
        left={
          <>
            <PageHeader
              title={t('profile.places.title')}
              aside={state.kind === 'ready' ? t('profile.places.count', { count: places.length, visited }) : undefined}
              as="h1"
            />
            {state.kind === 'ready' && places.length > 0 && (
              <Toolbar
                places={places}
                filters={filters}
                onFilters={narrow}
                sort={sort}
                onSort={(next) => {
                  setSort(next)
                  setSpread(0)
                  setTurn(null)
                }}
              />
            )}
            {toggleFailed && (
              <p role="alert" className="mb-1 text-sm text-destructive">
                {t('profile.places.toggleFailed')}
              </p>
            )}
            <RegisterState
              state={state.kind}
              empty={places.length === 0}
              noMatch={lines.length === 0}
              onRetry={retry}
              onClear={() => narrow(NO_REGISTER_FILTERS)}
            />
            {list(leftRef, leftLines)}
            {/* Kept on every spread, empty or not: the list keeps the same height, so the pages the same lines. */}
            <div className="mt-2 flex h-10 shrink-0 items-center max-lg:hidden">
              {current > 0 && (
                <button
                  type="button"
                  onClick={() => turnPage(-1)}
                  className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold"
                >
                  <ChevronLeft aria-hidden className="size-4" />
                  {t('profile.places.previous')}
                </button>
              )}
            </div>
          </>
        }
        right={
          <div className="flex min-h-0 flex-1 flex-col max-lg:hidden">
            {list(rightRef, rightLines)}
            <div className="mt-2 flex h-10 shrink-0 items-center justify-between gap-3">
              {/* The register's own count: the booklet's page numbers stay those of the tab. */}
              <span className="text-xs text-card-muted-foreground">
                {lastSpread > 0 && t('profile.places.spread', { current: current + 1, total: lastSpread + 1 })}
              </span>
              {current < lastSpread && (
                <button
                  type="button"
                  onClick={() => turnPage(1)}
                  className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold"
                >
                  {t('profile.places.next')}
                  <ChevronRight aria-hidden className="size-4" />
                </button>
              )}
            </div>
          </div>
        }
      />
    </div>
  )
}

/**
 * How many lines of the register fit in a list, measured as the booklet changes size, and the ref to give that list.
 * A ref callback rather than an object: each turned page mounts a new list, which must be measured in turn.
 */
function useLineCapacity(): [number, (element: HTMLUListElement | null) => void] {
  const [capacity, setCapacity] = useState(DEFAULT_LINES_PER_PAGE)
  const [element, setElement] = useState<HTMLUListElement | null>(null)
  useLayoutEffect(() => {
    if (element === null) {
      return
    }
    const observer = new ResizeObserver(([entry]) => {
      const fitting = Math.floor(entry.contentRect.height / LINE_PX)
      if (fitting > 0) {
        setCapacity(fitting)
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return [capacity, setElement]
}

// The search field, then "Filter" and "Sort", each opening its menu.
function Toolbar({
  places,
  filters,
  onFilters,
  sort,
  onSort,
}: {
  places: readonly Place[]
  filters: RegisterFilters
  onFilters: (filters: RegisterFilters) => void
  sort: RegisterSort
  onSort: (sort: RegisterSort) => void
}) {
  const { t } = useTranslation()
  const [sortOpen, setSortOpen] = useState(false)

  return (
    <div className="mb-2 space-y-2">
      <label className="relative block">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-card-muted-foreground"
        />
        <input
          type="search"
          value={filters.search}
          onChange={(event) => onFilters({ ...filters, search: event.target.value })}
          placeholder={t('profile.places.search')}
          aria-label={t('profile.places.search')}
          className="block min-h-10 w-full rounded-md bg-field pr-3 pl-9 text-base text-card-foreground ring-1 ring-card-foreground/20 outline-none ring-inset placeholder:text-card-muted-foreground focus-visible:ring-2 focus-visible:ring-selection sm:text-sm"
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        <FiltersMenu places={places} filters={filters} onFilters={onFilters} />
        <PanelMenu
          open={sortOpen}
          onOpenChange={setSortOpen}
          title={t('profile.places.sortTitle')}
          widthClassName="w-56"
          raised
          trigger={
            <button type="button" className={cn(PILL, 'data-[state=open]:bg-card-foreground/8')}>
              {t('profile.places.sort', { order: t(`profile.places.sorts.${sort}`) })}
            </button>
          }
        >
          <div role="group" aria-label={t('profile.places.sortTitle')} className="flex flex-col gap-1">
            {SORTS.map((each) => (
              <button
                key={each}
                type="button"
                aria-pressed={each === sort}
                onClick={() => {
                  onSort(each)
                  setSortOpen(false)
                }}
                className={cn(PILL, PILL_PRESSED, 'justify-start')}
              >
                {t(`profile.places.sorts.${each}`)}
              </button>
            ))}
          </div>
        </PanelMenu>
      </div>
    </div>
  )
}

// "Filter": the countries and categories of the library, a chip each, then priority and the visited ones.
function FiltersMenu({
  places,
  filters,
  onFilters,
}: {
  places: readonly Place[]
  filters: RegisterFilters
  onFilters: (filters: RegisterFilters) => void
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const active = activeFilterCount(filters)
  const countries = [...new Set(places.map((place) => place.country))].toSorted((a, b) =>
    countryName(a, i18n.language).localeCompare(countryName(b, i18n.language), i18n.language),
  )
  const toggled = <T,>(list: readonly T[], value: T) =>
    list.includes(value) ? list.filter((each) => each !== value) : [...list, value]
  const heading = 'mt-3 mb-1.5 text-xs font-semibold text-card-muted-foreground first:mt-0'

  return (
    <PanelMenu
      open={open}
      onOpenChange={setOpen}
      title={t('places.filters.title')}
      widthClassName="w-[min(20rem,calc(100vw-1rem))]"
      raised
      trigger={
        <button
          type="button"
          className={cn(PILL, 'data-[state=open]:bg-card-foreground/8', active > 0 && PILL_ON)}
          aria-label={active > 0 ? t('places.filters.openActive', { count: active }) : undefined}
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          {t('places.filters.open')}
          {active > 0 && <span aria-hidden>· {active}</span>}
        </button>
      }
      action={
        // Kept in place while hidden: the first filter ticked moves nothing in the menu.
        <button
          type="button"
          onClick={() => onFilters({ ...NO_REGISTER_FILTERS, search: filters.search })}
          tabIndex={active > 0 ? undefined : -1}
          aria-hidden={active > 0 ? undefined : true}
          className={cn('text-xs font-semibold underline underline-offset-2', active === 0 && 'invisible')}
        >
          {t('places.filters.clear')}
        </button>
      }
    >
      <p className={heading}>{t('profile.places.countries')}</p>
      <div className="flex flex-wrap gap-1.5">
        {countries.map((code) => (
          <button
            key={code}
            type="button"
            aria-pressed={filters.countries.includes(code)}
            onClick={() => onFilters({ ...filters, countries: toggled(filters.countries, code) })}
            className={cn(PILL, PILL_PRESSED)}
          >
            {countryName(code, i18n.language)}
          </button>
        ))}
      </div>
      <p className={heading}>{t('profile.places.categories')}</p>
      <div className="flex flex-wrap gap-1.5">
        {usedCategories(places).map((category: PlaceCategory) => (
          <button
            key={category}
            type="button"
            aria-pressed={filters.categories.includes(category)}
            onClick={() => onFilters({ ...filters, categories: toggled(filters.categories, category) })}
            className={cn(PILL, PILL_PRESSED, 'pl-1')}
          >
            <PlaceDot category={category} small />
            {t(`places.category.${category}`)}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-dotted border-card-foreground/30 pt-3">
        <button
          type="button"
          aria-pressed={filters.mustDo}
          onClick={() => onFilters({ ...filters, mustDo: !filters.mustDo })}
          className={cn(PILL, PILL_PRESSED)}
        >
          <Star aria-hidden className="size-3.5" />
          {t('places.filters.mustDo')}
        </button>
        <button
          type="button"
          aria-pressed={filters.hideVisited}
          onClick={() => onFilters({ ...filters, hideVisited: !filters.hideVisited })}
          className={cn(PILL, PILL_PRESSED)}
        >
          {t('places.filters.hideVisited')}
        </button>
      </div>
    </PanelMenu>
  )
}

// What the register shows instead of lines: loading, failed, no place yet, or none left by the filters.
function RegisterState({
  state,
  empty,
  noMatch,
  onRetry,
  onClear,
}: {
  state: 'loading' | 'ready' | 'failed'
  empty: boolean
  noMatch: boolean
  onRetry: () => void
  onClear: () => void
}) {
  const { t } = useTranslation()
  if (state === 'loading') {
    return (
      <div aria-busy className="space-y-3 pt-2" aria-label={t('profile.places.loading')}>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="h-5 animate-pulse rounded bg-card-foreground/10 motion-reduce:animate-none" />
        ))}
      </div>
    )
  }
  if (state === 'failed') {
    return (
      <div role="alert" className="pt-2 text-sm">
        <p>{t('profile.places.loadFailed')}</p>
        <button type="button" onClick={onRetry} className={cn(PAGE_OUTLINE_BUTTON, 'mt-3')}>
          {t('profile.places.retry')}
        </button>
      </div>
    )
  }
  if (empty) {
    return (
      <div className="pt-2 text-sm">
        <p>{t('profile.places.empty')}</p>
        <Link to="/" className={cn(PAGE_OUTLINE_BUTTON, 'mt-3')}>
          {t('profile.places.toGlobe')}
          <ArrowRight aria-hidden className="size-4 text-ink" />
        </Link>
      </div>
    )
  }
  if (noMatch) {
    return (
      <div className="pt-2 text-sm">
        <p>{t('places.filters.none')}</p>
        <button type="button" onClick={onClear} className={cn(PAGE_OUTLINE_BUTTON, 'mt-3')}>
          {t('places.filters.clearAll')}
        </button>
      </div>
    )
  }
  return null
}

// A place: its box to tick it visited, its category, its name (crossed once visited), a star if it is a must, its
// town and country.
function PlaceLine({ place, onToggle }: { place: Place; onToggle: () => void }) {
  const { t } = useTranslation()
  return (
    <li className="flex h-9 items-center gap-2.5 border-b border-dashed border-card-foreground/20">
      <button
        type="button"
        role="checkbox"
        aria-checked={place.visited}
        aria-label={t('profile.places.visited', { name: place.name })}
        onClick={onToggle}
        className="grid size-5 shrink-0 place-items-center rounded-[3px] border-[1.5px] border-card-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {place.visited && <Check aria-hidden className="size-3.5" strokeWidth={3} />}
      </button>
      <PlaceDot category={shownCategory(place.category)} small />
      <OpenOnMap place={place} />
      {place.mustDo && <Star aria-label={t('places.mustDo')} className="size-3.5 shrink-0 fill-ink text-ink" />}
      {place.city !== undefined && (
        <span className="min-w-0 shrink truncate text-xs text-card-muted-foreground">{place.city}</span>
      )}
      <span className="tag-title ml-auto shrink-0 text-[0.8125rem] leading-none text-card-muted-foreground">
        {place.country}
      </span>
    </li>
  )
}

// The name of a place, asking before leaving the profile for its country's map: a small dark card, standing out on
// the page, with the country's flag and name, the place and its town.
function OpenOnMap({ place }: { place: Place }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const country = countryName(place.country, i18n.language)
  return (
    <Popover.Root>
      <Popover.Trigger
        className={cn(
          'tag-title min-w-0 truncate text-left text-[0.9375rem] leading-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          place.visited && 'text-card-muted-foreground line-through decoration-[1.5px]',
        )}
      >
        {place.name}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-label={t('profile.places.openQuestion', { name: place.name, country })}
          className="tag-appear z-50 w-60 rounded-lg bg-primary p-3 text-primary-foreground shadow-[0_14px_30px_rgb(0_0_0/0.45)]"
        >
          <div className="flex items-center gap-2">
            <Flag code={place.country} className="h-3.5 w-[1.125rem]" />
            <span className="tag-title min-w-0 truncate text-base leading-none">{country}</span>
          </div>
          <p className="mt-1 truncate text-xs text-primary-foreground/70">
            {place.city === undefined ? place.name : `${place.name} · ${place.city}`}
          </p>
          <div className="mt-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void navigate(`/countries/${encodeURIComponent(place.country)}?place=${encodeURIComponent(place.id)}`)
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-card px-3 text-sm font-semibold text-card-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t('profile.places.openMap')}
              <ArrowRight aria-hidden className="size-4 text-ink" />
            </button>
            <Popover.Close className="min-h-9 rounded-md px-2.5 text-sm text-primary-foreground/75 hover:text-primary-foreground">
              {t('profile.places.cancel')}
            </Popover.Close>
          </div>
          <Popover.Arrow className="fill-primary" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
