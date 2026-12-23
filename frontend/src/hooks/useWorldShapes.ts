import { useEffect, useState } from 'react'

import { countryPath } from '../lib/worldMap.ts'
import { fetchCountries } from '../services/countries.ts'

/** A country of the flat world map: its code and its SVG path. */
export type WorldShape = { code: string; path: string }

/** The shapes of the flat world map, as loaded. */
export type WorldShapesState = { kind: 'loading' } | { kind: 'ready'; shapes: WorldShape[] } | { kind: 'failed' }

/** The globe's countries projected once for the profile's flat world map (WorldMap). */
export function useWorldShapes(): WorldShapesState {
  const [state, setState] = useState<WorldShapesState>({ kind: 'loading' })
  useEffect(() => {
    let cancelled = false
    fetchCountries()
      .then((countries) => {
        if (!cancelled) {
          const shapes = countries.features
            .map((country) => ({ code: country.properties.code, path: countryPath(country.geometry) }))
            .filter(({ path }) => path !== '')
          setState({ kind: 'ready', shapes })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error('world map shapes failed to load', error)
          setState({ kind: 'failed' })
        }
      })
    return () => {
      cancelled = true
    }
  }, [])
  return state
}
