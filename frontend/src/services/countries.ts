import type { Feature, MultiPolygon } from 'geojson'

import type { Countries, CountryInfo, CountryInfoLanguage, CountryMapFile } from '../models/country.ts'

/** Served from public/, prepared by scripts/build-countries.mjs. */
const COUNTRIES_URL = '/geo/countries.json'
const HTTP_NOT_FOUND = 404

// One download for the whole app: the globe and the country page both ask for it, at the same time when a country's URL
// is opened directly.
let countriesRequest: Promise<Countries> | undefined

/**
 * The countries of the globe, downloaded once. Not cancellable, as another caller may be waiting for it; a failed
 * download is tried again next call.
 */
export function fetchCountries(): Promise<Countries> {
  countriesRequest ??= downloadCountries().catch((error: unknown) => {
    countriesRequest = undefined
    throw error
  })
  return countriesRequest
}

async function downloadCountries(): Promise<Countries> {
  const response = await fetch(COUNTRIES_URL)
  if (!response.ok) {
    throw new Error(`countries failed to load (HTTP ${response.status})`)
  }
  return (await response.json()) as Countries
}

/** OpenFreeMap's dark style, for a country's map: free vector tiles from OpenStreetMap, no key needed. */
export const COUNTRY_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'

/** The files of a country's map besides its own: the ones MapLibre loads. */
export type CountryMapLayer = 'islands' | 'mask'

/** Path of a file of the country `code`'s map, prepared by scripts/build-country-maps.mjs. */
export function countryMapPath(code: string, layer: CountryMapLayer | null = null): string {
  return `/geo/maps/${code}${layer === null ? '' : `.${layer}`}.json`
}

/**
 * Downloads what the page needs of the country `code`'s map (upper case): null when the country has none (no detailed
 * part near its framed area).
 */
export async function fetchCountryMap(code: string, signal?: AbortSignal): Promise<CountryMapFile | null> {
  const response = await fetch(countryMapPath(code), { signal })
  if (response.status === HTTP_NOT_FOUND) {
    return null
  }
  if (!response.ok) {
    throw new Error(`${code} map failed to load (HTTP ${response.status})`)
  }
  return (await response.json()) as CountryMapFile
}

/**
 * Downloads the mask of the country `code`'s map, the land around it (build-country-maps.mjs): null when the country
 * has no map.
 */
export async function fetchCountryMask(code: string): Promise<MultiPolygon | null> {
  const response = await fetch(countryMapPath(code, 'mask'))
  if (response.status === HTTP_NOT_FOUND) {
    return null
  }
  if (!response.ok) {
    throw new Error(`${code} mask failed to load (HTTP ${response.status})`)
  }
  return ((await response.json()) as Feature<MultiPolygon>).geometry
}

/**
 * Starts downloading, during the globe's flight, what the map of the country `code` will load once built: the style,
 * the coastline and the mask. Only the browser's cache keeps them; a failure is the map's to report, later.
 */
export function prefetchCountryMap(code: string): void {
  for (const url of [COUNTRY_MAP_STYLE_URL, countryMapPath(code, 'islands'), countryMapPath(code, 'mask')]) {
    fetch(url).catch(() => undefined)
  }
}

/**
 * Asks the backend for the fact sheet of the country `code` (upper case), its summary in `language`: never the
 * external services directly. Throws when the API cannot answer.
 */
export async function fetchCountryInfo(
  code: string,
  language: CountryInfoLanguage,
  signal?: AbortSignal,
): Promise<CountryInfo> {
  const response = await fetch(`/api/countries/${code}?lang=${language}`, { signal })
  if (!response.ok) {
    throw new Error(`${code} info failed to load (HTTP ${response.status})`)
  }
  return (await response.json()) as CountryInfo
}
