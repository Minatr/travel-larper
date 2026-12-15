import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { CountryInfoPanel } from '../components/CountryInfoPanel.tsx'
import { CountryMap } from '../components/CountryMap.tsx'
import { PageContainer } from '../components/PageContainer.tsx'
import { TerritoryInsets, TerritoryPassList } from '../components/TerritoryInsets.tsx'
import { useCountry } from '../hooks/useCountry.ts'
import { useKeyPress } from '../hooks/useKeyPress.ts'
import { usePlaceName } from '../hooks/usePlaceName.ts'
import { useReveal } from '../hooks/useReveal.ts'
import { countryName } from '../lib/countryName.ts'
import type { CountryPlace } from '../lib/authLinkState.ts'
import { type CountryTransition, FADE_MS } from '../lib/countryTransition.ts'
import { findInset } from '../lib/territories.ts'
import { NotFoundPage } from './NotFoundPage.tsx'

/** Props of {@link CountryPage}. */
type CountryPageProps = CountryTransition & {
  /** The country, and the distant territory shown instead of the mainland (an unknown one is ignored). */
  place: CountryPlace
  /** A tag is open over the page: the page stays, out of reach, and Escape is the tag's. */
  covered: boolean
}

/**
 * Page of a country, `/countries/:code` (`?territory=french-guiana` for one of its distant territories): its map,
 * above the globe, invisible until the map is ready. GlobePage draws it, from the URL or under a tag.
 */
export function CountryPage({ place, covered, flying, onCountryShown, onMapMove }: CountryPageProps) {
  const { t, i18n } = useTranslation()
  const { code } = place
  const country = useCountry(code)
  const placeName = usePlaceName()
  const inset = findInset(code, place.territory)
  const map = country.kind === 'found' ? country.map : null
  // A new array only when the area changes: the map glides on each new one.
  const view = useMemo(
    () => (map === null ? null : (map.insets.find((entry) => entry.inset.id === inset?.id)?.bounds ?? map.bounds)),
    [map, inset?.id],
  )
  const { visible, loading, failed, onMapReady, onMapFailed } = useReveal(flying)
  useEffect(() => {
    if (visible) {
      onCountryShown()
    }
  }, [visible, onCountryShown])
  // Escape goes back to the globe, like the back link; during the flight, it undoes a click on the wrong country.
  const navigate = useNavigate()
  useKeyPress('Escape', () => void navigate('/'), { enabled: !covered })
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
      <Overlay visible={visible} covered={covered}>
        {built && map !== null && view !== null && territoryProps !== null && (
          <>
            <CountryMap
              name={title}
              data={map}
              view={view}
              onReady={onMapReady}
              onFailed={onMapFailed}
              onMove={onMapMove}
            />
            {/* Before the territories' drawer, and stopping above it on a computer. */}
            <CountryInfoPanel
              code={code}
              title={title}
              reservedBottom={map.insets.length === 0 ? 0 : insetsHeight}
              territories={
                map.insets.length === 0
                  ? null
                  : { count: map.insets.length, list: <TerritoryPassList {...territoryProps} /> }
              }
            />
            <TerritoryInsets {...territoryProps} onHeight={setInsetsHeight} />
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
// panels' layers inside it, under the tag drawn after it.
function Overlay({ visible, covered, children }: { visible: boolean; covered: boolean; children: ReactNode }) {
  return (
    <div
      className="absolute inset-0 isolate bg-background"
      style={{
        opacity: visible ? 1 : 0,
        transition: `opacity ${FADE_MS}ms ease-out`,
      }}
    >
      <div inert={!visible || covered} className="absolute inset-0">
        {children}
      </div>
    </div>
  )
}
