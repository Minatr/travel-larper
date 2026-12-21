import { ChevronLeft, CircleAlert } from 'lucide-react'
import { type CSSProperties, type ReactNode, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { useAuth } from '../hooks/useAuth.ts'
import { useClamped } from '../hooks/useClamped.ts'
import { useCountryInfo } from '../hooks/useCountryInfo.ts'
import { useDrawerDrag } from '../hooks/useDrawerDrag.ts'
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe.ts'
import { useLiftedCredit } from '../hooks/useLiftedCredit.ts'
import { useMeasuredHeight } from '../hooks/useMeasuredHeight.ts'
import type { PlaceFilterControls } from '../hooks/usePlaceFilters.ts'
import type { PlaceSheetControls } from '../hooks/usePlaceSheet.ts'
import type { PlaceSortControls } from '../hooks/usePlaceSort.ts'
import type { PlacesState } from '../hooks/usePlaces.ts'
import { useScrollbarGutter } from '../hooks/useScrollbarGutter.ts'
import { currencyLabel, languagesLabel } from '../lib/countryFacts.ts'
import { PAPER_PANEL, PRINTED_LABEL } from '../lib/paperStyles.ts'
import { filterPlaces, filtersActive } from '../lib/placeFilters.ts'
import { isPhoneWidth } from '../lib/screen.ts'
import { cn } from '../lib/utils.ts'
import type { Place } from '../models/place.ts'
import type { CountryInfo } from '../models/country.ts'
import { CountryNoteSection } from './CountryNoteSection.tsx'
import { Flag } from './Flag.tsx'
import { PlaceSheetHeader } from './PlaceSheet.tsx'
import { PlacesSummary, PlacesTab } from './PlacesTab.tsx'

/** Room left between the panel and the drawer below it: the drawer's 16 px from the bottom, then 12 px. */
const RESERVED_GAP_PX = 28
/** How far a tab's content follows a finger before it has faded out, in pixels. */
const SWIPE_FADE_PX = 400

/** Props of {@link CountryInfoPanel}. */
type CountryInfoPanelProps = {
  /** ISO code of the country, any case. */
  code: string
  /** Name shown: the country's, or "France · Réunion" on a distant territory. */
  title: string
  /** The user's places in the country, in their own tab and summed up in the overview. */
  places: PlacesState
  /** The filters of the places, over their list; the tab counts the places they leave. */
  filters: PlaceFilterControls
  /** The order of the list of places. */
  sort: PlaceSortControls
  /** On a phone, the passes of its distant territories, in their own tab; null without any. */
  territories: { count: number; list: ReactNode } | null
  /** On a computer, the height of what lies at the bottom of the map (the territories' drawer), in pixels. */
  reservedBottom?: number
  /** True while the search bar's list is open: on a phone, the drawer folds out of its way. */
  searching?: boolean
  /**
   * True while a point is picked or adjusted on the map: on a phone, the drawer folds out of its way, and unfolds on
   * the places after.
   */
  placingPoint?: boolean
  /** The selected place's sheet: opening one shows the "Places" tab, and unfolds the drawer on a phone. */
  sheet: PlaceSheetControls
  /** Opens the form of a place, to change it. */
  onEditPlace: (place: Place) => void
}

/**
 * The country's paper panel, over its map: the way back to the globe, its flag and name, then two tabs: the overview
 * (currencies, languages, the user's places summed up, their notes and the Wikivoyage summary) and the user's places.
 * On a computer, top left, as tall as its content. On a phone, a drawer at the bottom, folded down to its name until
 * pulled up (dragged, or its handle tapped), with a third tab for its distant territories; choosing a territory folds
 * it again.
 */
export function CountryInfoPanel({
  code,
  title,
  places,
  filters,
  sort,
  territories,
  reservedBottom = 0,
  searching = false,
  placingPoint = false,
  sheet,
  onEditPlace,
}: CountryInfoPanelProps) {
  const { t } = useTranslation()
  const state = useCountryInfo(code)
  // Open for one place: the page of another (a territory chosen in the drawer) starts folded.
  const [openFor, setOpenFor] = useState<string | null>(null)
  const open = openFor === title
  const setOpen = (next: boolean) => setOpenFor(next ? title : null)
  // Folded when a search starts; reopened by hand only.
  const [wasSearching, setWasSearching] = useState(searching)
  if (searching !== wasSearching) {
    setWasSearching(searching)
    if (searching) {
      setOpenFor(null)
    }
  }
  const [wasPlacingPoint, setWasPlacingPoint] = useState(placingPoint)
  const [tab, setTabState] = useState<Tab>('overview')
  // From which side the shown tab came in: its content slides from there.
  const [tabFrom, setTabFrom] = useState<'next' | 'previous' | null>(null)
  // The tabs in their order, as a finger swipes through them: the territories' only on a phone, where it shows.
  const tabs: Tab[] =
    territories !== null && isPhoneWidth() ? ['overview', 'places', 'territories'] : ['overview', 'places']
  const setTab = (next: Tab) => {
    if (next !== tab) {
      setTabFrom(tabs.indexOf(next) > tabs.indexOf(tab) ? 'next' : 'previous')
    }
    setTabState(next)
  }
  if (placingPoint !== wasPlacingPoint) {
    setWasPlacingPoint(placingPoint)
    setOpenFor(placingPoint ? null : title)
    if (!placingPoint) {
      setTab('places')
    }
  }
  // A place selected (on the map, in the search): its sheet shows, in the "Places" tab.
  const selectedId = sheet.selected?.id ?? null
  const [shownSelection, setShownSelection] = useState<string | null>(null)
  if (selectedId !== shownSelection) {
    setShownSelection(selectedId)
    if (selectedId !== null) {
      setTab('places')
      setOpenFor(title)
    }
  }
  const showTerritories = open && territories !== null && tab === 'territories'
  // A computer has no territories tab (they have their own drawer there): it shows the overview instead.
  const shownTab = tab === 'territories' ? 'overview' : tab
  const bodyId = useId()
  const sectionRef = useRef<HTMLElement>(null)
  // The drawer spans the phone's width: the map's credit, which must stay visible, goes above it.
  useLiftedCredit(sectionRef, true)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  useScrollbarGutter(scrollAreaRef)
  const drag = useDrawerDrag(open, setOpen, scrollAreaRef)
  // A finger swiping sideways turns the tabs, as in a phone's apps; not over a place's sheet, which has none.
  const swipe = useHorizontalSwipe(
    scrollAreaRef,
    open && sheet.selected === null,
    (step) => tabs[tabs.indexOf(tab) + step] !== undefined,
    (step) => setTab(tabs[tabs.indexOf(tab) + step]),
  )
  const bodyRef = useRef<HTMLDivElement>(null)
  const bodyHeight = useMeasuredHeight(bodyRef)

  return (
    <section
      ref={sectionRef}
      data-covers-map
      aria-label={title}
      style={
        {
          '--reserved-bottom': `${reservedBottom === 0 ? 0 : reservedBottom + RESERVED_GAP_PX}px`,
          transform: drag.offset === 0 ? undefined : `translateY(${drag.offset}px)`,
        } as CSSProperties
      }
      className={cn(
        PAPER_PANEL,
        'max-h-[80dvh] sm:max-h-[calc(100dvh-2rem-var(--reserved-bottom))]',
        !drag.dragging && 'transition-transform duration-200 ease-out motion-reduce:transition-none',
      )}
    >
      {/* Phone only: the drawer's top follows a finger, up or down; its handle is also a button, tapped or clicked. */}
      <div {...drag.handlers} className="touch-none sm:touch-auto">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={open ? t('countryInfo.fold') : t('countryInfo.unfold')}
          onClick={() => {
            if (drag.isTap()) {
              setOpen(!open)
            }
          }}
          className="relative block h-7 w-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:hidden"
        >
          <span
            aria-hidden
            className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-card-foreground/25"
          />
        </button>
        {sheet.selected !== null ? (
          <div className={cn('px-3.5 sm:pt-3', !open && 'pb-3.5 sm:pb-0')}>
            <PlaceSheetHeader place={sheet.selected} sheet={sheet} />
          </div>
        ) : (
          <div className={cn('flex items-center gap-2.5 px-3.5 sm:pt-3', !open && 'pb-3.5 sm:pb-0')}>
            <Link
              to="/"
              aria-label={t('country.backToGlobe')}
              className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-primary text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <ChevronLeft aria-hidden className="size-5" />
            </Link>
            <Flag code={code} className="h-[27px] w-9 rounded-[3px]" />
            <h1 className="tag-title line-clamp-2 min-w-0 flex-1 text-[1.75rem] leading-[0.95]">{title}</h1>
          </div>
        )}
      </div>
      {/*
       * Folded on a phone, only the name shows. Too wide for a phone, the tabs scroll, faded at the right edge; they
       * drag the drawer too, as a finger going down there means it (pan-x: sideways, they scroll).
       */}
      <div
        {...drag.handlers}
        role="tablist"
        className={cn(
          'max-sm:touch-pan-x',
          'mt-3 flex shrink-0 gap-1 overflow-x-auto border-b border-card-foreground/12 px-3.5 [scrollbar-width:none] max-sm:mask-[linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]',
          (!open || sheet.selected !== null) && 'hidden',
          sheet.selected === null && 'sm:flex',
        )}
      >
        <TabButton selected={tab === 'overview'} controls={bodyId} onSelect={() => setTab('overview')}>
          {t('countryInfo.overview')}
        </TabButton>
        <TabButton selected={shownTab === 'places'} controls={bodyId} onSelect={() => setTab('places')}>
          {t('places.tab')}
          {places.kind === 'ready' && (
            <Count
              value={
                filtersActive(filters.filters)
                  ? t('places.countOf', {
                      shown: filterPlaces(places.places, filters.filters, null, filters.area).length,
                      total: places.places.length,
                    })
                  : String(places.places.length)
              }
            />
          )}
        </TabButton>
        {territories !== null && (
          <TabButton
            selected={tab === 'territories'}
            controls={bodyId}
            onSelect={() => setTab('territories')}
            className="sm:hidden"
          >
            {t('country.territories', { count: territories.count })}
            <Count value={String(territories.count)} />
          </TabButton>
        )}
      </div>
      {/*
        On a phone, its height follows its content's, measured, so that it slides: when the drawer opens or folds, when
        a tab is chosen, when the summary unrolls. Folded, it keeps its content but at no height, out of sight.
      */}
      <div
        ref={scrollAreaRef}
        id={bodyId}
        role="tabpanel"
        style={{ '--body-height': `${open ? bodyHeight : 0}px` } as CSSProperties}
        className={cn(
          'scrollbar-paper h-(--body-height) min-h-0 overflow-x-hidden overflow-y-auto transition-[height,visibility] duration-400 ease-sheet motion-reduce:transition-none sm:visible sm:h-auto',
          !open && 'invisible',
        )}
      >
        <div ref={bodyRef} className="pr-[max(0px,calc(0.875rem-var(--scrollbar-gutter,0px)))] pb-3.5 pl-3.5">
          <div
            key={tab}
            style={
              swipe.offset === 0
                ? undefined
                : { transform: `translateX(${swipe.offset}px)`, opacity: 1 - Math.abs(swipe.offset) / SWIPE_FADE_PX }
            }
            className={cn(
              !swipe.dragging && 'transition-[transform,opacity] duration-300 ease-sheet',
              tabFrom === 'next' && 'tab-in-next',
              tabFrom === 'previous' && 'tab-in-previous',
            )}
          >
            {shownTab === 'overview' && (
              <div className={cn(showTerritories && 'hidden sm:block')}>
                <Body state={state} code={code.toUpperCase()} places={places} onSeePlaces={() => setTab('places')} />
              </div>
            )}
            {shownTab === 'places' && (
              <PlacesTab state={places} sheet={sheet} filters={filters} sort={sort} onEdit={onEditPlace} />
            )}
            {showTerritories && <div className="pt-3 sm:hidden">{territories.list}</div>}
          </div>
        </div>
      </div>
    </section>
  )
}

/** The tabs of the panel. */
type Tab = 'overview' | 'places' | 'territories'

type TabButtonProps = {
  selected: boolean
  controls: string
  onSelect: () => void
  children: ReactNode
  className?: string
}

function TabButton({ selected, controls, onSelect, children, className }: TabButtonProps) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-controls={controls}
      onClick={onSelect}
      className={cn(
        'relative flex min-h-11 shrink-0 items-center px-2.5 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        selected
          ? 'text-card-foreground after:absolute after:inset-x-2 after:-bottom-px after:h-[3px] after:rounded-t after:bg-primary'
          : 'text-card-muted-foreground',
        className,
      )}
    >
      {children}
    </button>
  )
}

// The space keeps "Places 3" apart for screen readers; the margin draws it.
function Count({ value }: { value: string }) {
  return (
    <>
      {' '}
      <span className="ml-1 rounded-full bg-card-foreground/8 px-1.5 text-xs">{value}</span>
    </>
  )
}

type BodyProps = {
  state: ReturnType<typeof useCountryInfo>
  code: string
  places: PlacesState
  onSeePlaces: () => void
}

function Body({ state, code, places, onSeePlaces }: BodyProps) {
  const { t } = useTranslation()
  const { state: auth } = useAuth()
  // The user's own notes come first: they are what helps during the trip. For anyone else, the invitation (or why an
  // account cannot keep notes) comes after the summary, out of the way. Nothing until the session is known.
  const notesFirst = auth.status === 'authenticated' && auth.user.status === 'active'
  const notes = auth.status === 'loading' ? null : <CountryNoteSection code={code} labelClassName={PRINTED_LABEL} />
  // Only with places to sum up: the tab tells the others (visitor, empty) what to do.
  const placesSummary =
    places.kind === 'ready' && places.places.length > 0 ? (
      <PlacesSummary places={places.places} labelClassName={PRINTED_LABEL} onSeeAll={onSeePlaces} />
    ) : null
  // Only the facts and the summary wait for the fact sheet (Wikivoyage may take seconds): the rest shows at once.
  return (
    <>
      {state.kind === 'loading' && <FactsSkeleton />}
      {state.kind === 'loaded' && <Facts info={state.info} />}
      {state.kind === 'failed' && (
        <div className="mt-3.5">
          <Notice>{t('countryInfo.unavailable')}</Notice>
        </div>
      )}
      {placesSummary && (
        <>
          <hr className="my-3 border-card-foreground/12" />
          {placesSummary}
        </>
      )}
      {notes && notesFirst && (
        <>
          <hr className="my-3 border-card-foreground/12" />
          {notes}
        </>
      )}
      {state.kind !== 'failed' && (
        <>
          <hr className="my-3 border-card-foreground/12" />
          {state.kind === 'loaded' ? <Summary info={state.info} /> : <SummarySkeleton />}
        </>
      )}
      {notes && !notesFirst && (
        <>
          <hr className="my-3 border-card-foreground/12" />
          {notes}
        </>
      )}
    </>
  )
}

function FactsSkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('countryInfo.loading')} className="mt-3.5 flex flex-col gap-2">
      <Skeleton className="w-3/5" />
      <Skeleton className="w-2/5" />
    </div>
  )
}

function SummarySkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2">
      <Skeleton className="w-full" />
      <Skeleton className="w-full" />
      <Skeleton className="w-2/3" />
    </div>
  )
}

function Facts({ info }: { info: CountryInfo }) {
  const { t, i18n } = useTranslation()
  if (info.currencies.length === 0 && info.languages.length === 0) {
    return null
  }
  return (
    <dl className="mt-3.5 grid grid-cols-[auto_1fr] items-baseline gap-x-3.5 gap-y-1.5">
      {info.currencies.length > 0 && (
        <>
          <dt className={PRINTED_LABEL}>{t('countryInfo.currency', { count: info.currencies.length })}</dt>
          <dd className="text-[0.9375rem] font-semibold">
            {info.currencies.map((currency) => (
              <span key={currency} className="block">
                {currencyLabel(currency, i18n.language)}
              </span>
            ))}
          </dd>
        </>
      )}
      {info.languages.length > 0 && (
        <>
          <dt className={PRINTED_LABEL}>{t('countryInfo.language', { count: info.languages.length })}</dt>
          <dd className="text-[0.9375rem] font-semibold">{languagesLabel(info.languages, i18n.language)}</dd>
        </>
      )}
    </dl>
  )
}

function Summary({ info }: { info: CountryInfo }) {
  const { t } = useTranslation()
  const { summary } = info
  return (
    <div>
      <h2 className={PRINTED_LABEL}>{t('countryInfo.summary')}</h2>
      {summary.status === 'available' && summary.text !== undefined ? (
        <SummaryText text={summary.text} url={summary.url} />
      ) : (
        <Notice>{summary.status === 'missing' ? t('countryInfo.missing') : t('countryInfo.summaryUnavailable')}</Notice>
      )}
    </div>
  )
}

// Cut to three lines; "Read more" unrolls the rest in place, the panel growing with it.
function SummaryText({ text, url }: { text: string; url?: string }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const textRef = useRef<HTMLParagraphElement>(null)
  const clamped = useClamped(textRef, text)
  return (
    <>
      <p ref={textRef} className={cn('mt-1.5 text-sm leading-relaxed', !expanded && 'line-clamp-3')}>
        {text}
      </p>
      {/*
        Unrolled, stuck to the bottom of the panel's scrolling area: "Show less" and the source stay in sight however
        long the summary (Serbia's, 1,400 characters). Not while cut to three lines: it would cover the section's title
        when only its top shows. Its own bottom padding takes the place of the panel's: as far from the edge stuck as
        at the very end.
      */}
      <div
        className={cn(
          'mt-1 -mb-3.5 flex flex-wrap items-center justify-between gap-x-3 bg-card pb-3.5 text-xs text-card-muted-foreground',
          expanded && 'sticky bottom-0',
        )}
      >
        {(clamped || expanded) && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="min-h-9 text-[0.8125rem] font-semibold text-card-foreground underline underline-offset-2"
          >
            {expanded ? t('countryInfo.readLess') : t('countryInfo.readMore')}
          </button>
        )}
        {/* Wikivoyage's licence (CC BY-SA) asks for the source and a link to it. */}
        <span className="ml-auto">
          {url !== undefined && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-card-foreground underline underline-offset-2"
            >
              {t('countryInfo.source')}
            </a>
          )}{' '}
          · CC BY-SA
        </span>
      </div>
    </>
  )
}

function Notice({ children }: { children: string }) {
  return (
    <p className="mt-1.5 flex gap-2.5 rounded-lg bg-card-foreground/6 p-2.5 text-[0.8125rem] text-card-muted-foreground">
      <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />
      {children}
    </p>
  )
}

function Skeleton({ className }: { className: string }) {
  return <span className={cn('block h-3 animate-pulse rounded bg-card-foreground/10', className)} />
}
