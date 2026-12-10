import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router'

import { CountryInfoPanel } from '../components/CountryInfoPanel.tsx'
import { CountryMap } from '../components/CountryMap.tsx'
import { PlaceAddedMessage, PlacePositionCard } from '../components/PlaceDraftCards.tsx'
import { PlaceDraftPanel } from '../components/PlaceDraftPanel.tsx'
import { PageContainer } from '../components/PageContainer.tsx'
import { TerritoryInsets, TerritoryPassList } from '../components/TerritoryInsets.tsx'
import { useCountry } from '../hooks/useCountry.ts'
import { useKeyPress } from '../hooks/useKeyPress.ts'
import { usePlaceName } from '../hooks/usePlaceName.ts'
import { usePlaceDraft } from '../hooks/usePlaceDraft.ts'
import { usePlaces } from '../hooks/usePlaces.ts'
import { useReveal } from '../hooks/useReveal.ts'
import { countryName } from '../lib/countryName.ts'
import { type CountryOutletContext, FADE_MS } from '../lib/countryTransition.ts'
import { findInset } from '../lib/territories.ts'
import { NotFoundPage } from './NotFoundPage.tsx'

/**
 * Page of a country, `/countries/:code`: its map, above the globe (GlobePage's outlet), invisible until the map is
 * ready. `?territory=french-guiana` shows one of its distant territories instead of the mainland; an unknown one is
 * ignored.
 */
export function CountryPage() {
  const { t, i18n } = useTranslation()
  const { code = '' } = useParams()
  const country = useCountry(code)
  const { state: places, addPlace } = usePlaces(code.toUpperCase())
  const draft = usePlaceDraft(code.toUpperCase(), addPlace)
  // Placed or named, the new place takes the panel's room; offered only, the panel stays.
  const adding = draft.draft !== null && draft.draft.step !== 'asking' ? draft.draft : null
  const placeName = usePlaceName()
  const [searchParams] = useSearchParams()
  const inset = findInset(code.toUpperCase(), searchParams.get('territory'))
  const map = country.kind === 'found' ? country.map : null
  // A new array only when the area changes: the map glides on each new one.
  const view = useMemo(
    () => (map === null ? null : (map.insets.find((entry) => entry.inset.id === inset?.id)?.bounds ?? map.bounds)),
    [map, inset?.id],
  )
  const { flying, onCountryShown, onMapMove } = useOutletContext<CountryOutletContext>()
  const { visible, loading, failed, onMapReady, onMapFailed } = useReveal(flying)
  useEffect(() => {
    if (visible) {
      onCountryShown()
    }
  }, [visible, onCountryShown])
  // Escape goes back to the globe, like the back link; during the flight, it undoes a click on the wrong country. While
  // a place is added, it drops that place instead.
  const navigate = useNavigate()
  useKeyPress('Escape', () => (draft.draft === null ? void navigate('/') : draft.cancel()))
  // Height of the territories' drawer, on a computer: the panel stops above it.
  const [insetsHeight, setInsetsHeight] = useState(0)

  if (country.kind === 'notFound') {
    return (
      <Overlay visible>
        <NotFoundPage />
      </Overlay>
    )
  }
  if (country.kind === 'unavailable' || failed) {
    return (
      <Overlay visible={!flying}>
        <PageContainer>
          <p>{t('country.unavailable')}</p>
        </PageContainer>
      </Overlay>
    )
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

  return (
    <Overlay visible={visible}>
      {map !== null && view !== null && territoryProps !== null && (
        <>
          <CountryMap
            name={title}
            data={map}
            view={view}
            onReady={onMapReady}
            onFailed={onMapFailed}
            onMove={onMapMove}
            places={places.kind === 'ready' ? places.places : null}
            draft={draft}
          />
          {/* Kept while a place is added, only hidden: its tab and its scroll come back as they were. */}
          <div hidden={adding !== null}>
            {/* Before the territories' drawer, and stopping above it on a computer. */}
            <CountryInfoPanel
              code={code}
              title={title}
              places={places}
              reservedBottom={map.insets.length === 0 ? 0 : insetsHeight}
              territories={
                map.insets.length === 0
                  ? null
                  : { count: map.insets.length, list: <TerritoryPassList {...territoryProps} /> }
              }
            />
            <TerritoryInsets {...territoryProps} onHeight={setInsetsHeight} />
          </div>
          {adding !== null && <PlaceDraftPanel draft={adding} controls={draft} />}
          {adding?.step === 'position' && (
            <PlacePositionCard onCancel={draft.cancel} onConfirm={() => draft.goTo('form')} />
          )}
          {draft.added !== null && <PlaceAddedMessage name={draft.added} />}
        </>
      )}
      {loading && (
        <p
          role="status"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md bg-card px-4 py-2 text-sm text-card-foreground shadow-lg"
        >
          {t('country.loading')}
        </p>
      )}
    </Overlay>
  )
}

// Covers the globe. Even invisible, it catches clicks: no second country opens during the transition. Its content is
// inert meanwhile: no click, no focus with Tab, nothing read by screen readers.
function Overlay({ visible, children }: { visible: boolean; children: ReactNode }) {
  return (
    <div
      className="absolute inset-0 bg-background"
      style={{
        opacity: visible ? 1 : 0,
        transition: `opacity ${FADE_MS}ms ease-out`,
      }}
    >
      <div inert={!visible} className="absolute inset-0">
        {children}
      </div>
    </div>
  )
}
