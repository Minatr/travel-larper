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

/**
 * The places of the user's library on the map of the country `code` (upper case), and how to show one just added
 * without loading them again.
 */
export function usePlaces(code: string): { state: PlacesState; addPlace: (place: Place) => void } {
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

  const addPlace = (place: Place) =>
    setLoaded((previous) =>
      previous?.key === key && previous.state.kind === 'ready'
        ? { key, state: { kind: 'ready', places: [...previous.state.places, place] } }
        : previous,
    )

  if (auth.status === 'loading') {
    return { state: { kind: 'loading' }, addPlace }
  }
  if (!active) {
    return { state: { kind: 'locked' }, addPlace }
  }
  return { state: loaded?.key === key ? loaded.state : { kind: 'loading' }, addPlace }
}
