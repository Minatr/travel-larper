import { useEffect, useState } from 'react'

import { hasMap } from '../lib/countryCode.ts'
import { type CountryMap, countryMapFromFile } from '../lib/countryMap.ts'
import type { Countries, CountryMapFile } from '../models/country.ts'
import { fetchCountries, fetchCountryMap, prefetchCountryMap } from '../services/countries.ts'

/** State of a country looked up by code: loading, found, unknown or failed. */
export type CountryState =
  { kind: 'loading' } | { kind: 'found'; map: CountryMap } | { kind: 'notFound' } | { kind: 'unavailable' }

/** Finds the country `code` (ISO, any case) and what its map needs. */
export function useCountry(code: string): CountryState {
  const [state, setState] = useState<CountryState>({ kind: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    loadCountry(code.toUpperCase(), controller.signal)
      .then((state) => {
        if (!controller.signal.aborted) {
          setState(state)
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error('country failed to load', error)
          setState({ kind: 'unavailable' })
        }
      })
    return () => controller.abort()
  }, [code])

  return state
}

async function loadCountry(code: string, signal: AbortSignal): Promise<CountryState> {
  if (!hasMap(code)) {
    return { kind: 'notFound' }
  }
  // The map is only built once the globe has landed: what it loads is downloaded meanwhile.
  prefetchCountryMap(code)
  // Both at once; the globe has most often downloaded the countries already.
  const [countries, file]: [Countries, CountryMapFile | null] = await Promise.all([
    fetchCountries(),
    fetchCountryMap(code, signal),
  ])
  if (!countries.features.some((feature) => feature.properties.code === code)) {
    return { kind: 'notFound' }
  }
  return file === null ? { kind: 'unavailable' } : { kind: 'found', map: countryMapFromFile(code, file) }
}
