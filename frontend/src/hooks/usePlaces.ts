import { useEffect, useState } from 'react'

import type { Place } from '../models/place.ts'
import { fetchPlaces } from '../services/places.ts'
import { useAuth } from './useAuth.ts'

/**
 * The user's places on a country's map: none to load for a visitor or an account not active (`locked`, the routes
 * refuse them), nothing known while the session is loading.
 */
export type PlacesState =
  { kind: 'loading' } | { kind: 'locked' } | { kind: 'failed' } | { kind: 'ready'; places: Place[] }

/** The places of a country's map, and how to show a change to them without loading them again. */
export type PlacesControls = {
  state: PlacesState
  /** Shows a place just added. */
  addPlace: (place: Place) => void
  /** Shows a place as changed, in its place in the list. */
  replacePlace: (place: Place) => void
  /** Takes a place off the list. */
  removePlace: (id: string) => void
}

/** The places of the user's library on the map of the country `code` (upper case). */
export function usePlaces(code: string): PlacesControls {
  const { state: auth } = useAuth()
  const active = auth.status === 'authenticated' && auth.user.status === 'active'
  const userId = auth.status === 'authenticated' ? auth.user.id : null
  // Tied to what it was loaded for: another country or another user is loading again, without a stale list between.
  const [loaded, setLoaded] = useState<{ key: string; state: PlacesState } | null>(null)
  const key = `${userId ?? ''}/${code}`

  useEffect(() => {
    if (!active) {
      return
    }
    const controller = new AbortController()
    fetchPlaces(code, controller.signal)
      .then((places) => setLoaded({ key, state: { kind: 'ready', places } }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error('places failed to load', error)
          setLoaded({ key, state: { kind: 'failed' } })
        }
      })
    return () => controller.abort()
  }, [active, code, key])

  // Changes the loaded list, if it is still the one shown.
  const edit = (change: (places: Place[]) => Place[]) =>
    setLoaded((previous) =>
      previous?.key === key && previous.state.kind === 'ready'
        ? { key, state: { kind: 'ready', places: change(previous.state.places) } }
        : previous,
    )
  const controls = {
    addPlace: (place: Place) => edit((places) => [...places, place]),
    replacePlace: (place: Place) => edit((places) => places.map((other) => (other.id === place.id ? place : other))),
    removePlace: (id: string) => edit((places) => places.filter((place) => place.id !== id)),
  }

  if (auth.status === 'loading') {
    return { state: { kind: 'loading' }, ...controls }
  }
  if (!active) {
    return { state: { kind: 'locked' }, ...controls }
  }
  return { state: loaded?.key === key ? loaded.state : { kind: 'loading' }, ...controls }
}
