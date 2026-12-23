import { describe, expect, it } from 'vitest'

import type { Place } from '../models/place.ts'
import { NO_REGISTER_FILTERS, paginate, type RegisterLine, registerLines } from './placeRegister.ts'

function place(id: string, country: string, name: string, extra: Partial<Place> = {}): Place {
  return {
    id,
    country,
    name,
    category: 'visit',
    mustDo: false,
    visited: false,
    latitude: 0,
    longitude: 0,
    paymentMethods: [],
    createdAt: `2026-12-0${id}T10:00:00Z`,
    updatedAt: `2026-12-0${id}T10:00:00Z`,
    ...extra,
  }
}

// The library as the API gives it: by country code, oldest first.
const library = [
  place('1', 'FR', 'Orsay', { city: 'Paris', mustDo: true }),
  place('4', 'FR', 'Église Saint-Eustache', { city: 'Paris', visited: true }),
  place('2', 'JP', 'Fushimi Inari', { category: 'nature' }),
  place('3', 'PT', 'Belém', { city: 'Lisbonne' }),
]
const names: Record<string, string> = { FR: 'France', JP: 'Japon', PT: 'Portugal' }
const lines = (filters = NO_REGISTER_FILTERS, sort: 'country' | 'name' | 'recent' = 'country') =>
  registerLines(library, filters, sort, (code) => names[code], 'fr')
const shown = (list: RegisterLine[]) =>
  list.map((line) => (line.kind === 'country' ? `# ${line.code} ${line.count}` : line.place.name))

describe('registerLines', () => {
  it('groups by country, the countries by name', () => {
    expect(shown(lines())).toEqual([
      '# FR 2',
      'Orsay',
      'Église Saint-Eustache',
      '# JP 1',
      'Fushimi Inari',
      '# PT 1',
      'Belém',
    ])
  })

  it('sorts by name, or the latest added first, without headings', () => {
    expect(shown(lines(NO_REGISTER_FILTERS, 'name'))).toEqual([
      'Belém',
      'Église Saint-Eustache',
      'Fushimi Inari',
      'Orsay',
    ])
    expect(shown(lines(NO_REGISTER_FILTERS, 'recent'))).toEqual([
      'Église Saint-Eustache',
      'Belém',
      'Fushimi Inari',
      'Orsay',
    ])
  })

  it('searches the name, town and address, case and accents aside', () => {
    expect(shown(lines({ ...NO_REGISTER_FILTERS, search: 'eglise' }))).toEqual(['# FR 1', 'Église Saint-Eustache'])
    expect(shown(lines({ ...NO_REGISTER_FILTERS, search: 'LISBONNE' }))).toEqual(['# PT 1', 'Belém'])
  })

  it('narrows to countries, categories, priority, and hides the visited ones', () => {
    expect(shown(lines({ ...NO_REGISTER_FILTERS, countries: ['JP', 'PT'] }))).toEqual([
      '# JP 1',
      'Fushimi Inari',
      '# PT 1',
      'Belém',
    ])
    expect(shown(lines({ ...NO_REGISTER_FILTERS, categories: ['nature'] }))).toEqual(['# JP 1', 'Fushimi Inari'])
    expect(shown(lines({ ...NO_REGISTER_FILTERS, mustDo: true }))).toEqual(['# FR 1', 'Orsay'])
    expect(shown(lines({ ...NO_REGISTER_FILTERS, hideVisited: true }))).not.toContain('Église Saint-Eustache')
  })
})

describe('paginate', () => {
  const pages = (capacity: number) => paginate(lines(), () => capacity).map(shown)

  it('fills each page, a country going on with its heading again', () => {
    expect(pages(3)).toEqual([
      ['# FR 2', 'Orsay', 'Église Saint-Eustache'],
      ['# JP 1', 'Fushimi Inari'],
      ['# PT 1', 'Belém'],
    ])
    expect(pages(2)[1]).toEqual(['# FR 2', 'Église Saint-Eustache'])
  })

  it('never ends a page on a heading', () => {
    // Four lines would leave JP's heading alone at the bottom.
    expect(pages(4)[0]).toEqual(['# FR 2', 'Orsay', 'Église Saint-Eustache'])
  })

  it('gives one empty page to an empty register', () => {
    expect(paginate([], () => 10)).toEqual([[]])
  })
})
