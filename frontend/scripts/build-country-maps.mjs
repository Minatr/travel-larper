/**
 * Builds public/geo/maps/: what each country's map needs, prepared once rather than at each click (TL-90). For each
 * country, three files: <CODE>.json (framing, label area, thumbnails), read by the page; <CODE>.islands.json (its
 * coastline) and <CODE>.mask.json (the dark land around it), loaded by MapLibre itself, off the page's main thread.
 * Also inputs.json: the fingerprint of the code used (mapInputs.mjs).
 *
 * Run by `make geo`, after build-country-shapes.mjs and build-country-borders.mjs. It runs the app's own TypeScript
 * (countryMapData), which Node reads as is from version 23.6 (the flag lets 22.6 and later do it too):
 *   node --experimental-strip-types scripts/build-country-maps.mjs
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

import { countryMapFile } from '../src/lib/countryMap.ts'
import { countryMapData } from '../src/lib/countryMapData.ts'
import { outsideMask } from '../src/lib/countryMask.ts'
import { WITHOUT_MAP } from './geo.mjs'
import { mapInputsFingerprint } from './mapInputs.mjs'

const COUNTRIES = new URL('../public/geo/countries.json', import.meta.url)
const SHAPES = new URL('../../data/geo/countries/', import.meta.url)
const BORDERS = new URL('../../data/geo/borders/', import.meta.url)
const OUTPUT = new URL('../public/geo/maps/', import.meta.url)

function readJson(url) {
  return JSON.parse(readFileSync(url, 'utf8'))
}

function write(name, value) {
  writeFileSync(new URL(name, OUTPUT), JSON.stringify(value) + '\n')
}

// A GeoJSON feature: what MapLibre expects at a source's URL.
function feature(geometry) {
  return { type: 'Feature', properties: {}, geometry }
}

rmSync(OUTPUT, { recursive: true, force: true })
mkdirSync(OUTPUT, { recursive: true })
const skipped = []
let written = 0
for (const { properties, geometry } of readJson(COUNTRIES).features) {
  const { code } = properties
  if (WITHOUT_MAP.has(code)) {
    continue
  }
  const detailed = readJson(new URL(`${code}.json`, SHAPES))
  const bordersFile = new URL(`${code}.json`, BORDERS)
  const borders = existsSync(bordersFile) ? readJson(bordersFile) : null
  const map = countryMapData(code, geometry, detailed, borders)
  if (map === null) {
    skipped.push(code)
    continue
  }
  write(`${code}.json`, countryMapFile(map))
  write(`${code}.islands.json`, feature(map.shape))
  write(`${code}.mask.json`, feature(outsideMask(map.mask, map.leftOut)))
  written += 1
}
write('inputs.json', { fingerprint: mapInputsFingerprint() })
console.log(`${written} country maps written to ${OUTPUT.pathname}`)
if (skipped.length > 0) {
  console.log(`No detailed part near the framed area, left without a map: ${skipped.join(', ')}`)
}
