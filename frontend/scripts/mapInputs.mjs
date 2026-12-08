/**
 * The code the country maps are prepared with (build-country-maps.mjs), and its fingerprint: written next to the maps
 * and compared by a test, so that a change to this code without `make geo` fails `make check` rather than serve stale
 * maps.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

/** Files whose content decides the prepared maps, from frontend/. */
export const MAP_INPUTS = [
  'scripts/build-country-maps.mjs',
  'public/geo/countries.json',
  'src/lib/countryBounds.ts',
  'src/lib/countryCode.ts',
  'src/lib/countryMap.ts',
  'src/lib/countryMapData.ts',
  'src/lib/countryMask.ts',
  'src/lib/countryShape.ts',
  'src/lib/geo.ts',
  'src/lib/microstates.json',
  'src/lib/microstates.ts',
  'src/lib/shapePath.ts',
  'src/lib/territories.ts',
  'src/lib/withoutMap.json',
]

/** Fingerprint of MAP_INPUTS. Line endings are made LF first: a Windows checkout must give the same as the CI's. */
export function mapInputsFingerprint() {
  const hash = createHash('sha256')
  for (const path of MAP_INPUTS) {
    hash.update(path)
    hash.update(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n'))
  }
  return hash.digest('hex')
}
