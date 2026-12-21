import { ChevronRight, CircleAlert, Hourglass, MapPinPlus, Star } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { PlaceFilterControls } from '../hooks/usePlaceFilters.ts'
import type { PlaceSheetControls } from '../hooks/usePlaceSheet.ts'
import type { PlaceSortControls } from '../hooks/usePlaceSort.ts'
import type { PlacesState } from '../hooks/usePlaces.ts'
import { useAuth } from '../hooks/useAuth.ts'
import { placesToName, shownCategory, usedCategories } from '../lib/placeCategories.ts'
import { filterPlaces, filtersActive } from '../lib/placeFilters.ts'
import { distanceMeters, formatDistance, sortPlaces, sortsByDistance } from '../lib/placeSort.ts'
import type { Place } from '../models/place.ts'
import { PlaceFiltersMenu } from './PlaceFilters.tsx'
import { PlaceDot } from './PlaceIcon.tsx'
import { PlaceSortMenu, PlaceSortOrigin } from './PlaceSortMenu.tsx'
import { PlaceSheet } from './PlaceSheet.tsx'
import { SignInInvite } from './SignInInvite.tsx'

/** Places named in the overview's summary: the rest are counted. */
const SUMMARY_NAMED = 3

/**
 * The "Places" tab of the country's panel: the order and the filters, then the user's places in the country that pass
 * them, in that order (with their distance when sorted by it), each opening its sheet; or the selected place's sheet.
 * A visitor is invited to log in; an account not active is told why it cannot keep places.
 */
export function PlacesTab({
  state,
  sheet,
  filters,
  sort,
  onEdit,
}: {
  state: PlacesState
  sheet: PlaceSheetControls
  filters: PlaceFilterControls
  sort: PlaceSortControls
  onEdit: (place: Place) => void
}) {
  const { t, i18n } = useTranslation()
  const { state: auth } = useAuth()

  if (state.kind === 'loading') {
    return (
      <div role="status" aria-label={t('places.loading')} className="flex flex-col gap-2.5 pt-3.5">
        {[0, 1, 2].map((row) => (
          <span key={row} className="block h-[30px] animate-pulse rounded-lg bg-card-foreground/10" />
        ))}
      </div>
    )
  }
  if (state.kind === 'locked') {
    if (auth.status !== 'authenticated') {
      return (
        <div className="pt-2">
          <SignInInvite message={t('places.invite')} />
        </div>
      )
    }
    const status = auth.user.status === 'pending' || auth.user.status === 'refused' ? auth.user.status : 'suspended'
    return <Notice icon={status === 'pending' ? Hourglass : CircleAlert}>{t(`places.inactive.${status}`)}</Notice>
  }
  if (state.kind === 'failed') {
    return <Notice icon={CircleAlert}>{t('places.unavailable')}</Notice>
  }
  if (sheet.selected !== null) {
    // Keyed: a confirmation left open on one place does not carry over to the next.
    return <PlaceSheet key={sheet.selected.id} place={sheet.selected} sheet={sheet} onEdit={onEdit} />
  }
  if (state.places.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1.5 px-2 pt-6 pb-3 text-center">
        <MapPinPlus aria-hidden strokeWidth={1.6} className="mb-1 size-8 text-card-muted-foreground" />
        <p className="text-[0.9375rem] font-semibold">{t('places.empty.title')}</p>
        <p className="text-[0.8125rem] text-card-muted-foreground">{t('places.empty.text')}</p>
      </div>
    )
  }
  const shown = filterPlaces(state.places, filters.filters, null, filters.area)
  // Sorted around a place: from where it stands now, moved or not since.
  const around = sort.sort === 'nearPlace' ? (state.places.find(({ id }) => id === sort.placeId) ?? null) : null
  const origin = around ?? (sortsByDistance(sort.sort) ? sort.origin : null)
  return (
    <>
      {/* Stays at the top while the list scrolls under it. */}
      <div className="sticky top-0 z-10 bg-card pt-2.5 pb-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[0.8125rem] text-card-muted-foreground">
            {filtersActive(filters.filters)
              ? t('places.filters.count', { count: shown.length, total: state.places.length })
              : t('places.count', { count: state.places.length })}
          </span>
          <PlaceSortMenu controls={sort} places={state.places} around={around}>
            <PlaceFiltersMenu places={state.places} controls={filters} />
          </PlaceSortMenu>
        </div>
        <PlaceSortOrigin controls={sort} around={around} />
      </div>
      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-2.5 px-2 pt-5 pb-2 text-center">
          <p className="text-[0.8125rem] text-card-muted-foreground">{t('places.filters.none')}</p>
          <button
            type="button"
            onClick={filters.clear}
            className="min-h-9 text-[0.8125rem] font-semibold underline underline-offset-2"
          >
            {t('places.filters.clearAll')}
          </button>
        </div>
      ) : (
        <ul className="flex flex-col pt-1.5">
          {sortPlaces(shown, sort.sort, origin, i18n.language).map((place) => (
            <PlaceRow
              key={place.id}
              place={place}
              distance={
                origin === null || place.id === around?.id
                  ? null
                  : formatDistance(distanceMeters(origin, place), i18n.language)
              }
              start={place.id === around?.id}
              onOpen={() => sheet.select(place.id)}
            />
          ))}
        </ul>
      )}
    </>
  )
}

function PlaceRow({
  place,
  distance,
  start,
  onOpen,
}: {
  place: Place
  distance: string | null
  /** The place the list is sorted around. */
  start: boolean
  onOpen: () => void
}) {
  const { t } = useTranslation()
  return (
    <li className="border-b border-card-foreground/10 last:border-b-0">
      <button
        type="button"
        onClick={onOpen}
        className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-card-foreground/6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <PlaceDot category={place.category} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[0.9375rem] font-semibold">
            <span className="truncate">{place.name}</span>
            {place.mustDo && (
              <Star aria-label={t('places.mustDo')} role="img" className="size-3.5 shrink-0 fill-ink text-ink" />
            )}
          </p>
          <p className="text-xs text-card-muted-foreground">
            {t(`places.category.${shownCategory(place.category)}`)}
            {place.city !== undefined && ` · ${place.city}`}
            {place.visited && ` · ${t('places.visited')}`}
          </p>
        </div>
        {start && (
          <span className="shrink-0 rounded-full bg-selection px-1.5 text-[0.6875rem] font-semibold text-selection-foreground">
            {t('places.sort.start')}
          </span>
        )}
        {distance !== null && (
          <span className="shrink-0 text-xs font-semibold text-card-muted-foreground tabular-nums">{distance}</span>
        )}
        <ChevronRight aria-hidden className="size-4 shrink-0 text-card-muted-foreground" />
      </button>
    </li>
  )
}

/**
 * "My places" in the overview, for an active account with places here: how many, their categories, the first names
 * (those to do absolutely first), and the way to the "Places" tab.
 */
export function PlacesSummary({
  places,
  labelClassName,
  onSeeAll,
}: {
  places: readonly Place[]
  labelClassName: string
  onSeeAll: () => void
}) {
  const { t } = useTranslation()
  const named = placesToName(places, SUMMARY_NAMED)
  const others = places.length - named.length
  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h2 className={labelClassName}>{t('places.mine', { count: places.length })}</h2>
        <button
          type="button"
          onClick={onSeeAll}
          className="min-h-9 text-[0.8125rem] font-semibold underline underline-offset-2"
        >
          {t('places.seeAll')}
        </button>
      </div>
      <div className="mt-1 flex items-center gap-3">
        <span className="flex shrink-0 -space-x-1.5">
          {usedCategories(places).map((category) => (
            <span key={category} className="rounded-full ring-2 ring-card">
              <PlaceDot category={category} small />
            </span>
          ))}
        </span>
        <p className="min-w-0 text-[0.8125rem] leading-snug">
          {named.map((place) => place.name).join(', ')}
          {others > 0 && <span className="text-card-muted-foreground"> {t('places.more', { count: others })}</span>}
        </p>
      </div>
    </section>
  )
}

function Notice({ icon: Icon, children }: { icon: typeof CircleAlert; children: ReactNode }) {
  return (
    <p className="mt-3.5 flex gap-2.5 rounded-lg bg-card-foreground/6 p-2.5 text-[0.8125rem] text-card-muted-foreground">
      <Icon aria-hidden className="mt-px size-4 shrink-0" />
      {children}
    </p>
  )
}
