import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'

import type { FoundPlace, Place } from '../models/place.ts'

import { CountryInfoPanel } from '../components/CountryInfoPanel.tsx'
import { CountryMap } from '../components/CountryMap.tsx'
import { MapReframeButton } from '../components/MapReframeButton.tsx'
import {
  FlashMessage,
  PlacePickingBanner,
  PlacePositionCard,
  PointAdjustBanner,
} from '../components/PlaceDraftCards.tsx'
import { PlaceSearchBar } from '../components/PlaceSearchBar.tsx'
import { PlaceDraftPanel } from '../components/PlaceDraftPanel.tsx'
import { PlaceFiltersTag } from '../components/PlaceFilters.tsx'
import { PageContainer } from '../components/PageContainer.tsx'
import { TerritoryInsets, TerritoryPassList } from '../components/TerritoryInsets.tsx'
import { useCountry } from '../hooks/useCountry.ts'
import { useFlashMessage } from '../hooks/useFlashMessage.ts'
import { useKeyPress } from '../hooks/useKeyPress.ts'
import { usePlaceAddress } from '../hooks/usePlaceAddress.ts'
import { countryAt, useCountryBorders, usePlaceArea } from '../hooks/usePlaceArea.ts'
import { usePlaceName } from '../hooks/usePlaceName.ts'
import { usePlaceDraft } from '../hooks/usePlaceDraft.ts'
import type { PlaceFocus } from '../hooks/usePlaceFocus.ts'
import { usePlaceFilters } from '../hooks/usePlaceFilters.ts'
import { usePlaces } from '../hooks/usePlaces.ts'
import { usePlaceSort } from '../hooks/usePlaceSort.ts'
import { usePlaceSheet } from '../hooks/usePlaceSheet.ts'
import { useReveal } from '../hooks/useReveal.ts'
import { hasMap } from '../lib/countryCode.ts'
import { countryName } from '../lib/countryName.ts'
import type { CountryPlace } from '../lib/authLinkState.ts'
import { type CountryTransition, FADE_MS } from '../lib/countryTransition.ts'
import type { Camera } from '../lib/mercatorCamera.ts'
import { placedDraft, type Position } from '../lib/placeDraft.ts'
import { areaOf } from '../lib/placeSearch.ts'
import { findInset, insetArea } from '../lib/territories.ts'
import { filterPlaces, filtersActive } from '../lib/placeFilters.ts'
import { isPhoneWidth } from '../lib/screen.ts'
import { AROUND_ZOOM } from '../lib/placePins.ts'
import { NotFoundPage } from './NotFoundPage.tsx'

// A country opened for a place: once its map is in, the place found there, or the position of the pin brought along.
type Arrival = { code: string; found: FoundPlace | null; position: Position }

/** Props of {@link CountryPage}. */
type CountryPageProps = CountryTransition & {
  /** The country, and the distant territory shown instead of the mainland (an unknown one is ignored). */
  place: CountryPlace
  /** A tag is open over the page: the page stays, out of reach, and Escape is the tag's. */
  covered: boolean
  /** No globe under the page (a country opened from its URL): its dark ground shows at once, the map fading in. */
  alone: boolean
}

// Between the distant territories' drawer and the filters' tag above it, on a computer.
const FILTERS_TAG_GAP_PX = 12
// The query parameter naming a place to open (the profile's register links to it).
const PLACE_PARAM = 'place'

/**
 * Page of a country, `/countries/:code` (`?territory=french-guiana` for one of its distant territories, `?place=<id>`
 * to open one of the user's places): its map, above the globe, invisible until the map is ready (only its dark ground
 * when opened from its URL, without a globe under it). GlobePage draws it, from the URL or under a tag.
 */
export function CountryPage({ place, covered, alone, flying, onCountryShown, onMapMove }: CountryPageProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { code } = place
  const country = useCountry(code)
  const placesControls = usePlaces(code.toUpperCase())
  const places = placesControls.state
  const filters = usePlaceFilters(code.toUpperCase())
  const sort = usePlaceSort(code.toUpperCase())
  // Sorted around a place since deleted: back to the order remembered.
  if (sort.sort === 'nearPlace' && places.kind === 'ready' && !places.places.some(({ id }) => id === sort.placeId)) {
    sort.clear()
  }
  const [flash, showFlash] = useFlashMessage()
  const sheet = usePlaceSheet(
    code.toUpperCase(),
    placesControls,
    (place) => showFlash(t('placeSheet.deleted', { name: place.name })),
    () => showFlash(t('placeSheet.gone')),
  )
  const draft = usePlaceDraft(code.toUpperCase(), {
    // Once added, a place is selected: its pin turns turquoise and its sheet opens, while its hours are looked up.
    onAdded: (place) => {
      placesControls.addPlace(place)
      sheet.select(place.id)
      // Hours typed in its form stay; otherwise they are looked up in OpenStreetMap.
      if (place.hoursStatus === undefined) {
        sheet.lookUpHours(place)
      }
      showFlash(t('placeDraft.added', { name: place.name }))
    },
    // Once changed, its sheet shows it again, as saved.
    onEdited: (place) => {
      placesControls.replacePlace(place)
      // Hours set back to OpenStreetMap's: looked up again.
      if (place.hoursStatus === undefined) {
        sheet.lookUpHours(place)
      }
      showFlash(t('placeDraft.edited'))
    },
    onGone: (id) => {
      placesControls.removePlace(id)
      sheet.close()
      showFlash(t('placeSheet.gone'))
    },
  })
  // A new place's pin leaves the place selected: its sheet closes, and the panel with it. Not on the offer: the panel,
  // shrunk to a sheet, would grow back over the point offered.
  const placeDraft = {
    ...draft,
    start: () => {
      sheet.close()
      draft.start()
    },
    placeAt: (...position: Parameters<typeof draft.placeAt>) => {
      sheet.close()
      draft.placeAt(...position)
    },
  }
  // A click on the map, off the pins, closes the sheet; not while a place is added or changed, its sheet underneath.
  const selectPlace = (id: string | null) => {
    if (id !== null) {
      sheet.select(id)
    } else if (draft.draft === null) {
      sheet.close()
    }
  }
  // Picking the point the nearest places are counted from, then adjusting it on a phone, its drawer folded; given up
  // if a place is added meanwhile.
  const pickingPoint = sort.status === 'picking' && draft.draft === null
  const placingPoint = (pickingPoint || sort.status === 'adjusting') && draft.draft === null
  // Placed or named, the new place takes the panel's room; offered only, the panel stays.
  const adding = placedDraft(draft.draft)
  const [searching, setSearching] = useState(false)
  // Each press of "reframe", in the country's panel: the map glides back to the whole of what it shows.
  const [reframes, setReframes] = useState(0)
  // Whether the map shows its whole area as framed: "reframe" is offered only once the user moved away from it.
  const [framed, setFramed] = useState(true)
  // The place chosen in the search bar, for the map to glide to.
  const [focus, setFocus] = useState<PlaceFocus | null>(null)
  const placeName = usePlaceName()
  const inset = findInset(code, place.territory)
  // The map shown: while another country opened from this one loads, the previous one stays (useCountry).
  const map = country.kind === 'found' ? country.map : null
  // The map of the country of the URL; null while it loads.
  const currentMap = map !== null && map.code === code.toUpperCase() ? map : null
  // For the online search, which only an active account has.
  const borders = useCountryBorders(currentMap !== null && places.kind !== 'locked' ? code.toUpperCase() : null)
  // Where the place offered, or its pin being placed, lies: in another country, that country's map is offered.
  const asked = draft.draft?.step === 'asking' ? draft.draft.position : null
  const pinArea = usePlaceArea(
    code.toUpperCase(),
    currentMap,
    asked ?? (adding?.step === 'position' ? adding.position : null),
  )
  const askNeighbor = asked !== null && pinArea?.kind === 'otherCountry' && hasMap(pinArea.code) ? pinArea.code : null
  const pinAddress = usePlaceAddress(adding?.position ?? null, places.kind !== 'locked')
  // A new array only when the area changes: the map glides on each new one. Kept while another country loads, so that
  // the map stays where it is until it can glide there.
  const currentView = useMemo(
    () =>
      currentMap === null
        ? null
        : (currentMap.insets.find((entry) => entry.inset.id === inset?.id)?.bounds ?? currentMap.bounds),
    [currentMap, inset?.id],
  )
  const [view, setView] = useState(currentView)
  if (currentView !== null && currentView !== view) {
    setView(currentView)
  }
  // Glides the map to `position`, in a distant territory if need be, which then opens; in one flight (`fly`) in a
  // country just opened for it; at `zoom` rather than among the place's streets.
  const glideTo = (position: Position, { fly = false, zoom }: { fly?: boolean; zoom?: number } = {}) => {
    const parts = currentMap?.insets.map((entry) => ({ id: entry.inset.id, bounds: insetArea(entry.inset) })) ?? []
    // The inset's area, margin included, as for its shape: a beach on the edge of its box still belongs to it.
    const area = areaOf(parts, position)
    if (area !== (inset?.id ?? null)) {
      void navigate({ search: area === null ? '' : `?territory=${area}` })
    }
    setFocus({ position, area, key: Date.now(), fly, zoom })
  }
  // A new place found online: the map glides to it, and its pin appears there. An address found is no name: the form
  // asks for one, the address kept under the pin.
  const chooseFound = (found: FoundPlace, fly = false) => {
    const position = { longitude: found.longitude, latitude: found.latitude }
    glideTo(position, { fly })
    sheet.close()
    draft.startFound(position, found.isAddress === true ? '' : found.name, found.category ?? null, found.osmRef)
  }
  // Another country opened for a place (TL-89): on the same map, which glides there once its files are in. Then the
  // place found there, or the pin brought along, is shown.
  const [arrival, setArrival] = useState<Arrival | null>(null)
  const arrivedRef = useRef<Arrival | null>(null)
  const arrive = useEffectEvent(({ found, position }: Arrival) => {
    if (found === null) {
      glideTo(position, { fly: true })
    } else {
      chooseFound(found, true)
    }
  })
  useEffect(() => {
    if (arrival !== null && currentMap?.code === arrival.code && arrivedRef.current !== arrival) {
      arrivedRef.current = arrival
      arrive(arrival)
    }
  }, [arrival, currentMap])
  const openCountry = (next: Arrival) => {
    setArrival(next)
    void navigate(`/countries/${next.code}`)
  }
  // The pin put in a neighbor country: that country opens, the place on its way following there.
  const openNeighbor = (next: string) => {
    const position = asked ?? adding?.position ?? null
    if (position !== null) {
      draft.follow(next)
      openCountry({ code: next, found: null, position })
    }
  }
  // A place found in another country: that country opens, then the place's pin appears there as if found in it.
  const chooseAbroad = (found: FoundPlace) => {
    const position = { longitude: found.longitude, latitude: found.latitude }
    void countryAt(position, code.toUpperCase()).then((next) => {
      if (next === null) {
        showFlash(t('placeSearch.abroadNoMap'))
      } else {
        sheet.close()
        openCountry({ code: next, found, position })
      }
    })
  }

  // The map's center, which the online search favors: read when a search starts, never a reason to render.
  const cameraRef = useRef<Camera | null>(null)
  const onMove = useCallback(
    (camera: Camera) => {
      cameraRef.current = camera
      onMapMove(camera)
    },
    [onMapMove],
  )
  const mapCenter = useCallback((): Position | null => {
    const center = cameraRef.current?.center
    return center === undefined ? null : { longitude: center[0], latitude: center[1] }
  }, [])
  const { visible, loading, failed, onMapReady, onMapFailed } = useReveal(flying)
  useEffect(() => {
    if (visible) {
      onCountryShown()
    }
  }, [visible, onCountryShown])
  // Escape goes back to the globe, like the back link; during the flight, it undoes a click on the wrong country. While
  // a place is added, it drops that place instead; while a place's sheet is open, it closes it.
  useKeyPress(
    'Escape',
    () => {
      if (draft.draft !== null) {
        draft.cancel()
      } else if (sheet.selected !== null) {
        sheet.close()
      } else {
        void navigate('/')
      }
    },
    { enabled: !covered },
  )
  // Height of the territories' drawer, on a computer: the panel stops above it.
  const [insetsHeight, setInsetsHeight] = useState(0)

  // A place in another part of the country (a distant territory, or the mainland from one): that part opens first.
  const choosePlace = (place: Place) => {
    // The inset's area, margin included, as for its shape: a beach on the edge of its box still belongs to it.
    const area = areaOf(map?.insets.map(({ inset }) => ({ id: inset.id, bounds: insetArea(inset) })) ?? [], place)
    if (area !== (inset?.id ?? null)) {
      void navigate({ search: area === null ? '' : `?territory=${area}` })
    }
    setFocus({ position: place, area, key: Date.now() })
    sheet.select(place.id)
  }
  // A place asked by the URL (?place=<id>, from the profile's register): opened once the map and the places are in,
  // as from the list; an unknown id is ignored.
  const [searchParams] = useSearchParams()
  const askedPlace = searchParams.get(PLACE_PARAM)
  const openedAskedRef = useRef<string | null>(null)
  const openAsked = useEffectEvent((id: string) => {
    const asked = places.kind === 'ready' ? places.places.find((other) => other.id === id) : undefined
    if (asked !== undefined) {
      choosePlace(asked)
    }
  })
  useEffect(() => {
    if (askedPlace !== null && places.kind === 'ready' && map !== null && openedAskedRef.current !== askedPlace) {
      openedAskedRef.current = askedPlace
      openAsked(askedPlace)
    }
  }, [askedPlace, places.kind, map])

  if (country.kind === 'notFound') {
    return (
      <Overlay visible covered={covered}>
        <NotFoundPage />
      </Overlay>
    )
  }
  if (country.kind === 'unavailable' || failed) {
    return (
      <Overlay visible={!flying} covered={covered}>
        <PageContainer>
          <p>{t('country.unavailable')}</p>
        </PageContainer>
      </Overlay>
    )
  }

  // One question at a time: opening the search closes the offer to add a place.
  const onSearchOpen = (open: boolean) => {
    setSearching(open)
    if (open && draft.draft?.step === 'asking') {
      draft.cancel()
    }
  }

  // Sorted around a place: the map shows it and its neighborhood.
  const sortAround = (placeId: string) => {
    sort.around(placeId)
    const place = places.kind === 'ready' ? places.places.find(({ id }) => id === placeId) : undefined
    if (place !== undefined) {
      glideTo(place, { zoom: AROUND_ZOOM })
    }
  }

  // Opened from the list: the map glides to it too.
  const openPlace = (id: string) => {
    const place = places.kind === 'ready' ? places.places.find((other) => other.id === id) : undefined
    if (place !== undefined) {
      choosePlace(place)
    }
  }

  const name = countryName(code, i18n.language)
  const title = placeName(code, inset?.id ?? null)
  const territoryProps =
    map === null
      ? null
      : {
          insets: map.insets,
          current: inset?.id ?? null,
          countryName: name,
          mainShape: map.mainShape,
          mainBounds: map.bounds,
        }

  // The pins left by the filters; the selected place's always.
  const shownPlaces =
    places.kind === 'ready' ? filterPlaces(places.places, filters.filters, sheet.selected?.id ?? null) : null

  // Built once the globe has landed: built during the flight, the map and the panel took the frames of its animation.
  const built = !flying
  return (
    <>
      <Overlay visible={visible} covered={covered} ground={alone}>
        {built && map !== null && view !== null && territoryProps !== null && (
          <>
            <CountryMap
              name={title}
              data={map}
              view={view}
              onReady={onMapReady}
              onFailed={onMapFailed}
              onMove={onMove}
              reframes={reframes}
              onFramed={setFramed}
              places={shownPlaces}
              draft={placeDraft}
              askNeighbor={askNeighbor}
              onOpenNeighbor={openNeighbor}
              focus={focus}
              selectedId={sheet.selected?.id ?? null}
              onSelectPlace={selectPlace}
              area={inset?.id ?? null}
              origin={{
                position: sort.sort === 'nearPoint' ? sort.origin : null,
                picking: pickingPoint,
                // On a phone, the list waits for the point to be adjusted, the drawer folded out of its way.
                onPick: (position) => sort.placePoint(position, isPhoneWidth()),
                onMove: sort.movePoint,
              }}
              // On a computer only: on a phone, the drawer leaves too little of the map in sight.
              onVisibleArea={filters.filters.visibleOnly && !isPhoneWidth() ? filters.setArea : undefined}
            />
            {/* Kept while a place is added, only hidden: its tab and its scroll come back as they were. */}
            <div hidden={adding !== null}>
              {/* Before the territories' drawer, and stopping above it on a computer. */}
              <CountryInfoPanel
                code={code}
                title={title}
                places={places}
                filters={filters}
                sort={{ ...sort, around: sortAround }}
                placingPoint={placingPoint}
                reservedBottom={map.insets.length === 0 ? 0 : insetsHeight}
                searching={searching}
                sheet={{ ...sheet, select: openPlace }}
                onEditPlace={draft.startEdit}
                territories={
                  map.insets.length === 0
                    ? null
                    : { count: map.insets.length, list: <TerritoryPassList {...territoryProps} /> }
                }
              />
              <TerritoryInsets {...territoryProps} onHeight={setInsetsHeight} />
              {/* Beside the panel, which lifts it above the drawer on a phone. */}
              {!framed && <MapReframeButton name={title} onReframe={() => setReframes((count) => count + 1)} />}
            </div>
            {adding === null && (
              <PlaceSearchBar
                places={places}
                onChoose={choosePlace}
                borders={borders}
                center={mapCenter}
                onChooseFound={chooseFound}
                onChooseAbroad={chooseAbroad}
                onPick={draft.pick}
                onOpenChange={onSearchOpen}
              />
            )}
            {draft.draft?.step === 'picking' && <PlacePickingBanner target="place" onCancel={draft.cancel} />}
            {pickingPoint && <PlacePickingBanner target="point" onCancel={sort.cancelPicking} />}
            {sort.status === 'adjusting' && draft.draft === null && <PointAdjustBanner onDone={sort.doneAdjusting} />}
            {adding === null &&
              draft.draft?.step !== 'picking' &&
              !placingPoint &&
              places.kind === 'ready' &&
              filtersActive(filters.filters) && (
                <PlaceFiltersTag
                  shown={filterPlaces(places.places, filters.filters, null, filters.area).length}
                  total={places.places.length}
                  liftPx={map.insets.length === 0 ? 0 : insetsHeight + FILTERS_TAG_GAP_PX}
                  onClear={filters.clear}
                />
              )}
            {adding !== null && (
              <PlaceDraftPanel
                country={code.toUpperCase()}
                draft={adding}
                controls={draft}
                places={places.kind === 'ready' ? places.places : []}
                address={pinAddress}
                onOpenPlace={choosePlace}
              />
            )}
            {adding?.step === 'position' && (
              <PlacePositionCard
                area={pinArea}
                address={pinAddress}
                // Moving the pin of a place being changed: going back keeps its form.
                onCancel={adding.editing === undefined ? draft.cancel : () => draft.goTo('form')}
                onConfirm={() => draft.goTo('form')}
                onOpenNeighbor={adding.editing === undefined ? openNeighbor : null}
              />
            )}
            {flash !== null && <FlashMessage message={flash} />}
          </>
        )}
      </Overlay>
      {/* From the landing on, above the globe and then the page: the map is built after the flight. */}
      {!flying && loading && (
        <p
          role="status"
          className="tag-appear-late absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md bg-card px-4 py-2 text-sm text-card-foreground shadow-lg"
        >
          {t('country.loading')}
        </p>
      )}
    </>
  )
}

// Covers the globe. Even invisible, it catches clicks: no second country opens during the transition. Its content is
// inert meanwhile, and under a tag: no click, no focus with Tab, nothing read by screen readers. `isolate` keeps the
// panels' layers inside it, under the tag drawn after it. With `ground`, its dark ground shows before its content.
function Overlay({
  visible,
  covered,
  ground = false,
  children,
}: {
  visible: boolean
  covered: boolean
  ground?: boolean
  children: ReactNode
}) {
  const fade = `opacity ${FADE_MS}ms ease-out`
  return (
    <div className="absolute inset-0 isolate">
      <div
        aria-hidden
        className="absolute inset-0 bg-background"
        style={{ opacity: visible || ground ? 1 : 0, transition: fade }}
      />
      <div
        inert={!visible || covered}
        className="absolute inset-0"
        style={{ opacity: visible ? 1 : 0, transition: fade }}
      >
        {children}
      </div>
    </div>
  )
}
