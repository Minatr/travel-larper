import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { mapInputsFingerprint } from './mapInputs.mjs'

describe('prepared country maps', () => {
  it('match the code that prepares them', () => {
    const { fingerprint } = JSON.parse(readFileSync(new URL('../public/geo/maps/inputs.json', import.meta.url), 'utf8'))
    expect(fingerprint, 'The code of the country maps changed since they were prepared: run `make geo`').toBe(
      mapInputsFingerprint(),
    )
  })
})
