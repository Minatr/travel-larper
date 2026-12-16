import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import type { FoundPlace, Place } from '../models/place.ts'

import { CountryInfoPanel } from '../components/CountryInfoPanel.tsx'
import { CountryMap } from '../components/CountryMap.tsx'
import { FlashMessage, PlacePickingBanner, PlacePositionCard } from '../components/PlaceDraftCards.tsx'
import { PlaceSearchBar } from '../components/PlaceSearchBar.tsx'
import { PlaceDraftPanel } from '../components/PlaceDraftPanel.tsx'
import { PageContainer } from '../components/PageContainer.tsx'
import { TerritoryInsets, TerritoryPassList } from '../components/TerritoryInsets.tsx'
import { useCountry } from '../hooks/useCountry.ts'
import { useFlashMessage } from '../hooks/useFlashMessage.ts'
import { useKeyPress } from '../hooks/useKeyPress.ts'
import { usePlaceAddress } from '../hooks/usePlaceAddress.ts'
import { useCountryBorders, usePlaceArea } from '../hooks/usePlaceArea.ts'
import { usePlaceName } from '../hooks/usePlaceName.ts'
import { usePlaceDraft } from '../hooks/usePlaceDraft.ts'
import type { PlaceFocus } from '../hooks/usePlaceFocus.ts'
import { usePlaces } from '../hooks/usePlaces.ts'
import { usePlaceSheet } from '../hooks/usePlaceSheet.ts'
import { useReveal } from '../hooks/useReveal.ts'
import { countryName } from '../lib/countryName.ts'
import type { CountryPlace } from '../lib/authLinkState.ts'
import { type CountryTransition, FADE_MS } from '../lib/countryTransition.ts'
import type { Camera } from '../lib/mercatorCamera.ts'
import { placedDraft, type Position } from '../lib/placeDraft.ts'
import { areaOf } from '../lib/placeSearch.ts'
import { findInset, insetArea } from '../lib/territories.ts'
import { NotFoundPage } from './NotFoundPage.tsx'

/** Props of {@link CountryPage}. */
type CountryPageProps = CountryTransition & {
  /** The country, and the distant territory shown instead of the mainland (an unknown one is ignored). */
  place: CountryPlace
  /** A tag is open over the page: the page stays, out of reach, and Escape is the tag's. */
  covered: boolean
  /** No globe under the page (a country opened from its URL): its dark ground shows at once, the map fading in. */
  alone: boolean
}

/**
 * Page of a country, `/countries/:code` (`?territory=french-guiana` for one of its distant territories): its map,
 * above the globe, invisible until the map is ready (only its dark ground when opened from its URL, without a globe
 * under it). GlobePage draws it, from the URL or under a tag.
 */
export function CountryPage({ place, covered, alone, flying, onCountryShown, onMapMove }: CountryPageProps) {
  const { t, i18n } = useTranslation()
  const { code } = place
  const country = useCountry(code)
  const placesControls = usePlaces(code.toUpperCase())
  const places = placesControls.state
  const [flash, showFlash] = useFlashMessage()
  const sheet = usePlaceSheet(
    code.toUpperCase(),
    placesControls,
    (place) => showFlash(t('placeSheet.deleted', { name: place.name })),
    () => showFlash(t('placeSheet.gone')),
  )
  const draft = usePlaceDraft(code.toUpperCase(), {
    // Once added, a place is selected: its pin turns turquoise and its sheet opens.
    onAdded: (place) => {
      placesControls.addPlace(place)
      sheet.select(place.id)
      showFlash(t('placeDraft.added', { name: place.name }))
    },
    // Once changed, its sheet shows it again, as saved.
    onEdited: (place) => {
      placesControls.replacePlace(place)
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
  // Placed or named, the new place takes the panel's room; offered only, the panel stays.
  const adding = placedDraft(draft.draft)
  const [searching, setSearching] = useState(false)
  // The place chosen in the search bar, for the map to glide to.
  const [focus, setFocus] = useState<PlaceFocus | null>(null)
  const placeName = usePlaceName()
  const inset = findInset(code, place.territory)
  const map = country.kind === 'found' ? country.map : null
  // For the online search, which only an active account has.
  const borders = useCountryBorders(map !== null && places.kind !== 'locked' ? code.toUpperCase() : null)
  const pinArea = usePlaceArea(code.toUpperCase(), map, adding?.step === 'position' ? adding.position : null)
  const pinAddress = usePlaceAddress(adding?.position ?? null, places.kind !== 'locked')
  // A new array only when the area changes: the map glides on each new one.
  const view = useMemo(
    () => (map === null ? null : (map.insets.find((entry) => entry.inset.id === inset?.id)?.bounds ?? map.bounds)),
    [map, inset?.id],
  )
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
  const navigate = useNavigate()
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

  // A new place found online: the map glides to it, to a distant territory if need be, and its pin appears there.
  const chooseFound = (found: FoundPlace) => {
    const position = { longitude: found.longitude, latitude: found.latitude }
    const area = areaOf(map?.insets.map(({ inset }) => ({ id: inset.id, bounds: insetArea(inset) })) ?? [], position)
    if (area !== (inset?.id ?? null)) {
      void navigate({ search: area === null ? '' : `?territory=${area}` })
    }
    setFocus({ position, area, key: Date.now() })
    sheet.close()
    draft.startFound(position, found.name, found.category ?? null)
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
              places={places.kind === 'ready' ? places.places : null}
              draft={placeDraft}
              focus={focus}
              selectedId={sheet.selected?.id ?? null}
              onSelectPlace={selectPlace}
              area={inset?.id ?? null}
            />
            {/* Kept while a place is added, only hidden: its tab and its scroll come back as they were. */}
            <div hidden={adding !== null}>
              {/* Before the territories' drawer, and stopping above it on a computer. */}
              <CountryInfoPanel
                code={code}
                title={title}
                places={places}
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
            </div>
            {adding === null && (
              <PlaceSearchBar
                places={places}
                onChoose={choosePlace}
                borders={borders}
                center={mapCenter}
                onChooseFound={chooseFound}
                onPick={draft.pick}
                onOpenChange={onSearchOpen}
              />
            )}
            {draft.draft?.step === 'picking' && <PlacePickingBanner onCancel={draft.cancel} />}
            {adding !== null && (
              <PlaceDraftPanel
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
