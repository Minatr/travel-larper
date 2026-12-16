import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useMatch, useNavigate } from 'react-router'

import { Globe } from '../components/Globe.tsx'
import { useShownCountry } from '../hooks/useShownCountry.ts'
import { GLOBE_IDLE_WAIT_MS } from '../lib/countryTransition.ts'
import type { Camera } from '../lib/mercatorCamera.ts'
import type { InsetId } from '../lib/territories.ts'
import { CountryPage } from './CountryPage.tsx'

/**
 * Home page: the globe, under the floating header, and above it the country page shown (useShownCountry); the globe
 * stays mounted to fly back on return. The tags (login, sign-up, account not active) open in the outlet, over the
 * globe or over the country page they were opened from, which then stays where it was.
 */
export function GlobePage() {
  const navigate = useNavigate()
  // A tag over the dimmed globe or country (login, sign-up, account): what is behind is out of reach, by keyboard and
  // screen readers too, as the dimmed layer only stops the pointer. The three hooks always run: no `||` between them.
  const onLogin = useMatch('/login') !== null
  const onRegister = useMatch('/register') !== null
  const onAccount = useMatch('/account') !== null
  const tagOpen = onLogin || onRegister || onAccount
  const shownCountry = useShownCountry()
  const countryOpen = shownCountry !== null
  const [countryShown, setCountryShown] = useState(false)
  // A flight to a country is on: its page waits for the globe to land.
  const [flying, setFlying] = useState(false)
  // Camera of the country's map, for the globe to fly back from: a ref, as it changes on every move and only the way
  // back reads it.
  const mapCameraRef = useRef<Camera | null>(null)
  // Set by the globe, to follow that camera under the page.
  const followMapRef = useRef<() => void>(() => {})
  // Opened from a country's URL, the globe waits for its map to show: built together, it slowed the map and showed
  // first. Built at once for the globe itself.
  const [globeBuilt, setGlobeBuilt] = useState(!countryOpen)
  if (!globeBuilt && !countryOpen) {
    setGlobeBuilt(true)
  }
  useEffect(() => {
    if (globeBuilt || !countryShown) {
      return
    }
    return whenIdle(() => setGlobeBuilt(true))
  }, [globeBuilt, countryShown])

  function openCountry(code: string, territory: InsetId | null) {
    mapCameraRef.current = null
    setCountryShown(false)
    setFlying(true)
    void navigate(territory === null ? `/countries/${code}` : `/countries/${code}?territory=${territory}`)
  }

  const onLanded = useCallback(() => setFlying(false), [])
  const onCountryShown = useCallback(() => setCountryShown(true), [])
  const onMapMove = useCallback((camera: Camera) => {
    mapCameraRef.current = camera
    followMapRef.current()
  }, [])

  return (
    <div className="globe-space relative flex-1">
      {/* No box of its own (`contents`): the globe keeps its layout. */}
      <div inert={tagOpen} className="contents">
        {globeBuilt && (
          <Globe
            onOpenCountry={openCountry}
            onLanded={onLanded}
            countryOpen={countryOpen}
            countryShown={countryOpen && countryShown}
            openPlace={shownCountry}
            mapCameraRef={mapCameraRef}
            followMapRef={followMapRef}
          />
        )}
      </div>
      {/*
        Drawn here rather than in the outlet: always at this place in the tree, the page is not rebuilt (nor its map
        reloaded) when a tag opens over it.
      */}
      {shownCountry !== null && (
        <CountryPage
          place={shownCountry}
          covered={tagOpen}
          alone={!globeBuilt}
          flying={flying}
          onCountryShown={onCountryShown}
          onMapMove={onMapMove}
        />
      )}
      <Outlet />
    </div>
  )
}

// Calls `callback` at the browser's first idle moment, or after GLOBE_IDLE_WAIT_MS; returns how to cancel it. Safari
// has no requestIdleCallback: the delay alone there.
function whenIdle(callback: () => void): () => void {
  const idle = window.requestIdleCallback as typeof window.requestIdleCallback | undefined
  if (idle !== undefined) {
    const id = window.requestIdleCallback(callback, { timeout: GLOBE_IDLE_WAIT_MS })
    return () => window.cancelIdleCallback(id)
  }
  const id = window.setTimeout(callback, GLOBE_IDLE_WAIT_MS)
  return () => window.clearTimeout(id)
}
