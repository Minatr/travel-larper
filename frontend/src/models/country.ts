import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson'

import type { Bounds } from '../lib/geo.ts'
import type { components } from './api.gen.ts'

/** Properties kept for each country by scripts/build-countries.mjs. */
export type CountryProperties = {
  /** ISO 3166-1 alpha-2 code, e.g. "FR". */
  code: string
  /** 1 to 7, chosen by Natural Earth so that neighbours never share one. */
  colorGroup: number
}

/** One country of public/geo/countries.json. */
export type Country = Feature<Polygon | MultiPolygon, CountryProperties>

/** The countries file: every country of the globe. */
export type Countries = FeatureCollection<Polygon | MultiPolygon, CountryProperties>

/**
 * A country's prepared map file (public/geo/maps/<CODE>.json, scripts/build-country-maps.mjs): the framed area, the
 * area of its labels, and the light shapes of its thumbnails, the mainland's and each distant territory's.
 */
export type CountryMapFile = {
  bounds: Bounds
  labelArea: MultiPolygon
  mainShape: MultiPolygon
  insets: { id: string; bounds: Bounds; shape: MultiPolygon }[]
}

/** A country's fact sheet, from GET /api/countries/{code}: currencies and languages as codes, Wikivoyage summary. */
export type CountryInfo = components['schemas']['CountryInfo']

/** Languages the fact sheet can be asked in: those of the app, which have a Wikivoyage edition. */
export type CountryInfoLanguage = 'en' | 'fr'

/** The user's private note on a country, from GET /api/countries/{code}/notes: empty text when there is none. */
export type CountryNote = components['schemas']['CountryNote']

/** Longest note the backend accepts, in characters (config.CountryNoteMaxLength). */
export const COUNTRY_NOTE_MAX_LENGTH = 5000
