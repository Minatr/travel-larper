import type { MultiPolygon, Polygon } from 'geojson'
import { Hand, LoaderCircle, MapPin, Search, Star, X } from 'lucide-react'
import { Fragment, type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { type LinkedPlaceSearch, useLinkedPlace } from '../hooks/useLinkedPlace.ts'
import { type OnlineSearch, useOnlineSearch } from '../hooks/useOnlineSearch.ts'
import type { PlacesState } from '../hooks/usePlaces.ts'
import { hasMap } from '../lib/countryCode.ts'
import { countryName } from '../lib/countryName.ts'
import { sortFoundPlaces } from '../lib/foundPlaces.ts'
import { type PastedLink, pastedLink } from '../lib/mapsLink.ts'
import { PAPER_CARD, PRINTED_LABEL } from '../lib/paperStyles.ts'
import { shownCategory } from '../lib/placeCategories.ts'
import { duplicateOf, type Position } from '../lib/placeDraft.ts'
import { placesMatching, whereIs } from '../lib/placeSearch.ts'
import { isTouchScreen } from '../lib/screen.ts'
import { cn } from '../lib/utils.ts'
import type { FoundPlace, Place } from '../models/place.ts'
import { Flag, FlaggedCountry } from './Flag.tsx'
import { LockedPlacesNotice } from './PlaceDraftCards.tsx'
import { Button } from './ui/button.tsx'
import { PlaceDot } from './PlaceIcon.tsx'

/** Props of {@link PlaceSearchBar}. */
type PlaceSearchBarProps = {
  /** The user's places in the country, searched by name. */
  places: PlacesState
  /** Called with the place chosen in the list. */
  onChoose: (place: Place) => void
  /**
   * The borders of the map's country: the places found online within them are offered, the others only shown. Null
   * while they download: the places found wait for them.
   */
  borders: Polygon | MultiPolygon | null
  /** The map's center, which the online search favors; null before the map is set up. */
  center: () => Position | null
  /** Called with a new place found online, chosen in the list. */
  onChooseFound: (place: FoundPlace) => void
  /** Called with a place found in another country, once the user agreed to open its map. */
  onChooseAbroad: (place: FoundPlace) => void
  /** Called when the user chooses to place a point on the map themselves. */
  onPick: () => void
  /** Called when the list opens or closes: on a phone, the country's drawer folds out of its way. */
  onOpenChange: (open: boolean) => void
}

/**
 * The search bar over a country's map: it finds the user's places by name, from the first letter; new places online
 * (OpenStreetMap), from the third, those of other countries only shown; or the place of a Google Maps link pasted in
 * it; and always ends on "Place a point on the map myself". Arrow keys move through the list, Enter chooses, Escape
 * closes it. A visitor, or an account not active, is told why instead.
 */
export function PlaceSearchBar({
  places,
  onChoose,
  borders,
  center,
  onChooseFound,
  onChooseAbroad,
  onPick,
  onOpenChange,
}: PlaceSearchBarProps) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [open, setOpenState] = useState(false)
  const [active, setActive] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const optionId = (index: number) => `${listId}-${index}`

  const locked = places.kind === 'locked'
  const saved = places.kind === 'ready' ? places.places : []
  // A link is not searched by name: a Google Maps link is read instead, another site only told.
  const pasted = pastedLink(query)
  const searched = useOnlineSearch(query, !locked && pasted === null, center)
  const linked = useLinkedPlace(query, !locked && pasted === 'googleMaps')
  const online = searched.kind === 'ready' && borders === null ? SORTING : searched
  const link = linked.kind === 'ready' && borders === null ? SORTING : linked
  const newPlaces = link.kind === 'ready' ? [link.place] : online.kind === 'ready' ? online.places : []
  const { here, abroad } = borders !== null ? sortFoundPlaces(newPlaces, borders, saved) : NOTHING_FOUND
  // The link's place already saved: that one is offered instead.
  const alreadySaved = link.kind === 'ready' ? duplicateOf(saved, link.place.name, link.place, null) : null
  const found = pasted === null ? placesMatching(saved, query) : alreadySaved === null ? [] : [alreadySaved]
  // The user's places, the new ones, then "Place a point myself": what the arrow keys go through.
  const choices: Choice[] = locked ? [] : [...found, ...here.map((place) => ({ found: place })), 'pick']

  const setOpen = (next: boolean) => {
    setOpenState(next)
    setActive(-1)
    onOpenChange(next)
  }
  const choose = (choice: Choice) => {
    setOpen(false)
    setQuery('')
    inputRef.current?.blur()
    if (choice === 'pick') {
      onPick()
    } else if ('found' in choice) {
      onChooseFound(choice.found)
    } else {
      onChoose(choice)
    }
  }
  const chooseAbroad = (place: FoundPlace) => {
    setOpen(false)
    setQuery('')
    inputRef.current?.blur()
    onChooseAbroad(place)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && open) {
      // Closes the list only: the page would otherwise go back to the globe.
      event.preventDefault()
      setOpen(false)
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && choices.length > 0) {
      event.preventDefault()
      if (!open) {
        setOpen(true)
      }
      const step = event.key === 'ArrowDown' ? 1 : -1
      // From none, down goes to the first, up to the last.
      setActive((current) =>
        current < 0 ? (step > 0 ? 0 : choices.length - 1) : (current + step + choices.length) % choices.length,
      )
    } else if (event.key === 'Enter' && open && choices.length > 0) {
      event.preventDefault()
      choose(choices[Math.max(active, 0)])
    }
  }

  return (
    <div
      className={cn(
        'absolute inset-x-2.5 top-[calc(0.625rem+env(safe-area-inset-top,0px))] z-10',
        // On a computer, between the panel and the account button.
        'sm:inset-x-auto sm:top-4 sm:left-[328px] sm:w-[min(32rem,calc(100%-328px-5rem))] 2xl:left-[368px] 2xl:w-[min(32rem,calc(100%-368px-5rem))]',
      )}
    >
      <div className={cn(PAPER_CARD, 'flex items-center gap-2 p-0 pr-1 pl-3.5 shadow-xl')}>
        <Search aria-hidden className="size-4 shrink-0 text-card-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={t('placeSearch.label')}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          placeholder={t('placeSearch.placeholder')}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(-1)
            if (!open) {
              setOpen(true)
            }
          }}
          onKeyDown={onKeyDown}
          className="min-h-12 min-w-0 flex-1 bg-transparent text-base text-card-foreground outline-none pointer-fine:text-sm placeholder:text-card-muted-foreground"
        />
        {query !== '' && (
          <button
            type="button"
            aria-label={t('placeSearch.clear')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
            className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-card-foreground/8"
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>

      {open && (
        // Pressed, the list keeps the focus in the field: a blur would close it before the click lands.
        <div
          onMouseDown={(event) => event.preventDefault()}
          className={cn(PAPER_CARD, 'mt-2 max-h-[min(28rem,calc(100dvh-8rem))] overflow-y-auto p-2 shadow-xl')}
        >
          {locked ? (
            <div className="p-1.5">
              <LockedPlacesNotice />
            </div>
          ) : (
            <>
              <Message places={places} query={query} pasted={pasted} found={found.length} online={online} />
              <ul id={listId} role="listbox" aria-label={t('placeSearch.label')}>
                {found.length > 0 && <GroupLabel>{t('placeSearch.mine')}</GroupLabel>}
                {found.map((place, index) => (
                  <Option key={place.id} id={optionId(index)} active={active === index} onChoose={() => choose(place)}>
                    <PlaceDot category={place.category} small />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <span className="truncate">{place.name}</span>
                        {place.mustDo && (
                          <Star
                            aria-label={t('places.mustDo')}
                            role="img"
                            className="size-3 shrink-0 fill-ink text-ink"
                          />
                        )}
                      </span>
                      <span className="block truncate text-xs text-card-muted-foreground">
                        {[t(`places.category.${shownCategory(place.category)}`), whereIs(place, query)]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </Option>
                ))}
                <OnlineGroup
                  online={pasted === 'googleMaps' ? link : online}
                  link={pasted === 'googleMaps'}
                  here={here}
                  abroad={abroad}
                  alreadySaved={alreadySaved !== null}
                >
                  {here.map((place, index) => {
                    const position = found.length + index
                    return (
                      <Option
                        key={`${place.name}|${place.latitude}|${place.longitude}`}
                        id={optionId(position)}
                        active={active === position}
                        onChoose={() => choose({ found: place })}
                      >
                        <FoundPlaceLine place={place} />
                      </Option>
                    )
                  })}
                </OnlineGroup>
                {abroad.length > 0 && <AbroadGroup places={abroad} onOpen={chooseAbroad} />}
                <Option
                  id={optionId(found.length + here.length)}
                  active={active === found.length + here.length}
                  onChoose={() => choose('pick')}
                  separated
                >
                  <Hand aria-hidden className="mx-1 size-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-semibold">{t('placeSearch.pick')}</span>
                    <span className="block text-xs text-card-muted-foreground">
                      {t(isTouchScreen() ? 'placeSearch.tipTouch' : 'placeSearch.tipMouse')}
                    </span>
                  </span>
                </Option>
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** What the list holds: one of the user's places, a new place found online, or "Place a point myself". */
type Choice = Place | { found: FoundPlace } | 'pick'

// Found, but not yet sorted between the country and abroad: shown as still searching.
const SORTING = { kind: 'loading' } as const
const NOTHING_FOUND = { here: [], abroad: [] }

// Why the search, or the reading of a link, gave nothing.
const FAILURE_TEXTS = {
  dailyLimit: 'placeSearch.dailyLimit',
  unavailable: 'placeSearch.unavailable',
  notAPlace: 'placeSearch.link.notAPlace',
} as const

// What the list says above its options: how to search, that none of the user's places matches (while the query is too
// short to search online, which then speaks for itself), that a link is not Google Maps', or that the places are not
// there.
function Message({
  places,
  query,
  pasted,
  found,
  online,
}: {
  places: PlacesState
  query: string
  pasted: PastedLink
  found: number
  online: OnlineSearch
}) {
  const { t } = useTranslation()
  let text = null
  if (places.kind === 'loading') {
    text = t('places.loading')
  } else if (places.kind === 'failed') {
    text = t('places.unavailable')
  } else if (query.trim() === '') {
    text = t('placeSearch.hint')
  } else if (pasted === 'other') {
    text = t('placeSearch.link.other')
  } else if (pasted === null && found === 0 && online.kind === 'idle') {
    text = t('placeSearch.none')
  }
  return text === null ? null : <p className="px-2 py-2 text-[0.8125rem] text-card-muted-foreground">{text}</p>
}

type OptionProps = {
  id: string
  active: boolean
  onChoose: () => void
  separated?: boolean
  children: ReactNode
}

function Option({ id, active, onChoose, separated = false, children }: OptionProps) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      onClick={onChoose}
      className={cn(
        'flex min-h-12 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-card-foreground/8',
        active && 'bg-card-foreground/8 outline-2 -outline-offset-2 outline-ring',
        separated && 'mt-1 border-t border-card-foreground/12 pt-2',
      )}
    >
      {children}
    </li>
  )
}

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <li role="presentation" className={cn(PRINTED_LABEL, 'px-2 pt-1.5 pb-1')}>
      {children}
    </li>
  )
}

// The new places found online in the map's country, or the place of a Google Maps link (`children`), or what keeps
// them from showing: the search (or the reading of the link) on its way, nothing found, a link to no place, the
// search not answering, the link's place already saved.
function OnlineGroup({
  online,
  link,
  here,
  abroad,
  alreadySaved,
  children,
}: {
  online: OnlineSearch | LinkedPlaceSearch
  link: boolean
  here: FoundPlace[]
  abroad: FoundPlace[]
  alreadySaved: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  if (online.kind === 'idle') {
    return null
  }
  let status: ReactNode = null
  if (online.kind === 'loading') {
    status = (
      <span className="flex items-center gap-2">
        <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
        {t(link ? 'placeSearch.link.reading' : 'placeSearch.searching')}
      </span>
    )
  } else if (online.kind === 'failed') {
    status = t(FAILURE_TEXTS[online.error])
  } else if (alreadySaved) {
    status = t('placeSearch.link.alreadySaved')
  } else if (here.length === 0) {
    status = t(abroad.length === 0 ? 'placeSearch.nothingFound' : 'placeSearch.nothingHere')
  }
  return (
    <>
      <GroupLabel>{t(link ? 'placeSearch.link.recognized' : 'placeSearch.new')}</GroupLabel>
      {status !== null && (
        <li role="presentation" aria-live="polite" className="px-2 py-2 text-[0.8125rem] text-card-muted-foreground">
          {status}
        </li>
      )}
      {children}
    </>
  )
}

// A new place: its guessed category's dot (a pin when none), its name and address. A dropped pin has no name. Abroad,
// the address starts with its country's flag and name.
function FoundPlaceLine({ place, abroad = null }: { place: FoundPlace; abroad?: string | null }) {
  const { t } = useTranslation()
  return (
    <>
      {place.category === undefined ? (
        <span aria-hidden className="grid size-[22px] shrink-0 place-items-center rounded-full bg-card-foreground/10">
          <MapPin className="size-3" />
        </span>
      ) : (
        <PlaceDot category={place.category} small />
      )}
      <span className={cn('min-w-0', abroad !== null && 'opacity-60')}>
        <span className="block truncate font-semibold">{place.name || t('placeSearch.link.unnamed')}</span>
        {abroad !== null ? (
          <span className="flex items-center gap-1.5 text-xs text-card-muted-foreground">
            <Flag code={place.country} />
            <span className="truncate">{[abroad, place.address].filter(Boolean).join(' · ')}</span>
          </span>
        ) : (
          place.address !== undefined && (
            <span className="block truncate text-xs text-card-muted-foreground">{place.address}</span>
          )
        )}
      </span>
    </>
  )
}

// The places found in other countries: shown greyed with their country. One whose country has a map offers to open it,
// once confirmed: the map moves to another country.
function AbroadGroup({ places, onOpen }: { places: FoundPlace[]; onOpen: (place: FoundPlace) => void }) {
  const { t, i18n } = useTranslation()
  const [asked, setAsked] = useState<FoundPlace | null>(null)
  return (
    <>
      <GroupLabel>{t('placeSearch.abroad')}</GroupLabel>
      {places.map((place) => {
        const country = countryName(place.country, i18n.language)
        const openable = hasMap(place.country)
        return (
          <Fragment key={`${place.name}|${place.latitude}|${place.longitude}`}>
            <li
              role="option"
              aria-selected={false}
              aria-disabled
              onClick={() => setAsked(openable ? place : null)}
              className={cn(
                'flex min-h-12 items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm',
                openable ? 'cursor-pointer hover:bg-card-foreground/8' : 'cursor-default',
              )}
            >
              <FoundPlaceLine place={place} abroad={country} />
            </li>
            {asked === place && (
              <li role="presentation" className="mx-2 mb-2 rounded-lg bg-card-foreground/6 p-2.5 text-[0.8125rem]">
                <p className="text-card-muted-foreground">{t('placeSearch.abroadConfirm')}</p>
                <FlaggedCountry code={place.country} className="mt-1 text-sm" />
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="outline"
                    className="min-h-10 flex-1 border-primary bg-transparent text-card-foreground hover:bg-card-foreground/8"
                    onClick={() => setAsked(null)}
                  >
                    {t('placeSearch.abroadCancel')}
                  </Button>
                  <Button className="min-h-10 flex-1" onClick={() => onOpen(place)}>
                    {t('placeSearch.abroadOpen')}
                  </Button>
                </div>
              </li>
            )}
          </Fragment>
        )
      })}
    </>
  )
}
