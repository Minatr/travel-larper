import type { MultiPolygon } from 'geojson'

import type { CountryMapFile } from '../models/country.ts'
import type { CountryMapData, InsetMap } from './countryMapData.ts'
import type { Bounds } from './geo.ts'
import { thumbnailShape } from './shapePath.ts'
import { findInset } from './territories.ts'

/**
 * What the page of a country needs for its map, from its prepared file. The coastline and the mask stay files, which
 * MapLibre loads itself (countryMapPath).
 */
export type CountryMap = {
  code: string
  /** Area to frame, the same as the globe's flight. */
  bounds: Bounds
  /** Light copy of the country's land, to keep only its labels: no Beausoleil, in France, on Monaco's map. */
  labelArea: MultiPolygon
  /** Light shape of the mainland, for its thumbnail once on an inset. */
  mainShape: MultiPolygon
  /** The country's distant territories, in a fixed order. */
  insets: InsetMap[]
}

/** The map of the country `code` from its file; a territory the app no longer knows is left out. */
export function countryMapFromFile(code: string, file: CountryMapFile): CountryMap {
  const insets = file.insets.flatMap(({ id, bounds, shape }) => {
    const inset = findInset(code, id)
    return inset === null ? [] : [{ inset, bounds, shape }]
  })
  return { code, bounds: file.bounds, labelArea: file.labelArea, mainShape: file.mainShape, insets }
}

/** The file of a country's map, from what was computed (build-country-maps.mjs): thumbnails made light already. */
export function countryMapFile(map: CountryMapData): CountryMapFile {
  return {
    bounds: map.bounds,
    labelArea: map.labelArea,
    mainShape: thumbnailShape(map.mainShape, map.bounds),
    insets: map.insets.map(({ inset, bounds, shape }) => ({
      id: inset.id,
      bounds,
      shape: thumbnailShape(shape, bounds),
    })),
  }
}
