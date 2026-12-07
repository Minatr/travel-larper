import { useCallback, useRef, useState } from 'react'
import { Outlet, useMatch, useNavigate } from 'react-router'

import { Globe } from '../components/Globe.tsx'
import { useShownCountry } from '../hooks/useShownCountry.ts'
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
        <Globe
          onOpenCountry={openCountry}
          onLanded={onLanded}
          countryOpen={countryOpen}
          countryShown={countryOpen && countryShown}
          openPlace={shownCountry}
          mapCameraRef={mapCameraRef}
          followMapRef={followMapRef}
        />
      </div>
      {/*
        Drawn here rather than in the outlet: always at this place in the tree, the page is not rebuilt (nor its map
        reloaded) when a tag opens over it.
      */}
      {shownCountry !== null && (
        <CountryPage
          place={shownCountry}
          covered={tagOpen}
          flying={flying}
          onCountryShown={onCountryShown}
          onMapMove={onMapMove}
        />
      )}
      <Outlet />
    </div>
  )
}
