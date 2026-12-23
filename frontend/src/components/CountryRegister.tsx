import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useLibrary } from '../hooks/useLibrary.ts'
import { useWorldShapes } from '../hooks/useWorldShapes.ts'
import { countryName } from '../lib/countryName.ts'
import { countryRegister, type CountrySort, type CountryVisit, countryVisits } from '../lib/countryVisits.ts'
import { PILL, PILL_PRESSED } from '../lib/panelPopup.ts'
import { PAGE_OUTLINE_BUTTON } from '../lib/paperStyles.ts'
import { cn } from '../lib/utils.ts'
import { Flag } from './Flag.tsx'
import { OpenMapPopover } from './OpenMapPopover.tsx'
import { BookSpread, PageHeader } from './ProfileBook.tsx'
import { WorldMap, WorldMapLegend } from './WorldMap.tsx'

const SORTS: readonly CountrySort[] = ['name', 'places']

/**
 * The profile's "Countries" section, drawn from the library: the world map of the countries visited (one of their
 * places visited) and planned (places to visit there) on the left page; their register on the right, the visited ones
 * then those planned.
 */
export function CountryRegister() {
  const { t, i18n } = useTranslation()
  const { state, retry } = useLibrary()
  const shapes = useWorldShapes()
  const [sort, setSort] = useState<CountrySort>('name')

  const visits = useMemo(() => (state.kind === 'ready' ? countryVisits(state.places) : []), [state])
  const register = countryRegister(visits, sort, (code) => countryName(code, i18n.language), i18n.language)

  return (
    <BookSpread
      left={
        <>
          <PageHeader
            title={t('profile.countries.title')}
            aside={
              state.kind === 'ready'
                ? t('profile.countries.count', { visited: register.visited.length, planned: register.planned.length })
                : undefined
            }
            as="h1"
          />
          <WorldMap shapes={shapes} visits={visits} />
          <WorldMapLegend />
          {state.kind === 'ready' && visits.length > 0 && (
            <CountryStats
              visited={register.visited.length}
              planned={register.planned.length}
              placesVisited={visits.reduce((sum, visit) => sum + visit.visitedPlaces, 0)}
              places={visits.reduce((sum, visit) => sum + visit.places, 0)}
            />
          )}
        </>
      }
      right={
        <>
          {visits.length > 1 && (
            <div className="mb-3 flex items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-card-muted-foreground">
                {t('profile.countries.sortLabel')}
              </span>
              {SORTS.map((each) => (
                <button
                  key={each}
                  type="button"
                  aria-pressed={sort === each}
                  onClick={() => setSort(each)}
                  className={cn(PILL, PILL_PRESSED)}
                >
                  {t(`profile.countries.sorts.${each}`)}
                </button>
              ))}
            </div>
          )}
          {state.kind === 'loading' && <RegisterSkeleton />}
          {state.kind === 'failed' && (
            <div role="alert" className="pt-2 text-sm">
              <p>{t('profile.countries.loadFailed')}</p>
              <button type="button" onClick={retry} className={cn(PAGE_OUTLINE_BUTTON, 'mt-3')}>
                {t('profile.places.retry')}
              </button>
            </div>
          )}
          {state.kind === 'ready' && visits.length === 0 && (
            <p className="pt-2 text-sm">{t('profile.countries.empty')}</p>
          )}
          {[
            {
              key: 'visited',
              title: t('profile.countries.visited', { count: register.visited.length }),
              list: register.visited,
            },
            {
              key: 'planned',
              title: t('profile.countries.planned', { count: register.planned.length }),
              list: register.planned,
            },
          ].map(
            ({ key, title, list }) =>
              list.length > 0 && (
                <section key={key} aria-label={title} className="mb-4">
                  <h2 className="tag-title flex h-9 items-end pb-1 text-[0.8125rem] tracking-wide text-ink">{title}</h2>
                  <ul>
                    {list.map((visit) => (
                      <CountryLine key={visit.code} visit={visit} />
                    ))}
                  </ul>
                </section>
              ),
          )}
        </>
      }
    />
  )
}

// The figures under the map, on a computer only, where the page would otherwise stay empty: on a phone the register
// follows at once.
function CountryStats({
  visited,
  planned,
  placesVisited,
  places,
}: {
  visited: number
  planned: number
  placesVisited: number
  places: number
}) {
  const { t } = useTranslation()
  const figures = [
    { value: String(visited), label: t('profile.countries.stats.visited', { count: visited }) },
    { value: String(planned), label: t('profile.countries.stats.planned', { count: planned }) },
    {
      value: `${String(placesVisited)}/${String(places)}`,
      label: t('profile.countries.stats.places', { count: places }),
    },
  ]
  return (
    <dl className="mt-6 grid grid-cols-3 gap-2.5 max-lg:hidden">
      {figures.map(({ value, label }) => (
        <div
          key={label}
          className="flex flex-col-reverse rounded-lg border-[1.5px] border-card-foreground/20 px-3.5 py-3"
        >
          <dt className="mt-1 text-xs text-card-muted-foreground">{label}</dt>
          <dd className="tag-title text-[2rem] leading-none">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

// A country: its flag, its name opening its map (after a confirmation), its places and those visited.
function CountryLine({ visit }: { visit: CountryVisit }) {
  const { t, i18n } = useTranslation()
  const name = countryName(visit.code, i18n.language)
  const places = t('profile.countries.places', { count: visit.places, visited: visit.visitedPlaces })

  return (
    <li className="flex h-9 items-center gap-2.5 border-b border-dashed border-card-foreground/20">
      <Flag code={visit.code} />
      <OpenMapPopover
        country={visit.code}
        detail={places}
        to={`/countries/${encodeURIComponent(visit.code)}`}
        label={t('profile.countries.openQuestion', { country: name })}
        className="text-[0.9375rem]"
      >
        {name}
      </OpenMapPopover>
      <span className="min-w-0 shrink truncate text-xs text-card-muted-foreground">{places}</span>
      <span className="tag-title ml-auto shrink-0 text-[0.8125rem] leading-none text-card-muted-foreground">
        {visit.code}
      </span>
    </li>
  )
}

function RegisterSkeleton() {
  const { t } = useTranslation()
  return (
    <div aria-busy className="space-y-3 pt-2" aria-label={t('profile.countries.loading')}>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="h-5 animate-pulse rounded bg-card-foreground/10 motion-reduce:animate-none" />
      ))}
    </div>
  )
}
