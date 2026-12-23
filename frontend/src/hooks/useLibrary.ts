import { useEffect, useState } from 'react'

import type { Place } from '../models/place.ts'
import { fetchAllPlaces, updatePlace } from '../services/places.ts'

/** The whole library, as loaded. */
export type LibraryState = { kind: 'loading' } | { kind: 'ready'; places: Place[] } | { kind: 'failed' }

/**
 * The whole library of the user, for the profile's register: loaded once, loaded again on `retry`. Ticking a place
 * visited shows at once and is saved behind; if saving fails, the tick goes back and `setVisited` says so.
 */
export function useLibrary() {
  const [state, setState] = useState<LibraryState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchAllPlaces(controller.signal)
      .then((places) => setState({ kind: 'ready', places }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error('library failed to load', error)
          setState({ kind: 'failed' })
        }
      })
    return () => controller.abort()
  }, [attempt])

  const replace = (id: string, change: (place: Place) => Place) =>
    setState((current) =>
      current.kind === 'ready'
        ? { kind: 'ready', places: current.places.map((place) => (place.id === id ? change(place) : place)) }
        : current,
    )

  async function setVisited(place: Place, visited: boolean): Promise<boolean> {
    replace(place.id, (shown) => ({ ...shown, visited }))
    const result = await updatePlace(place.id, { visited })
    if (!result.ok) {
      replace(place.id, (shown) => ({ ...shown, visited: !visited }))
      return false
    }
    replace(place.id, () => result.place)
    return true
  }

  function retry() {
    setState({ kind: 'loading' })
    setAttempt((count) => count + 1)
  }

  return { state, setVisited, retry }
}
