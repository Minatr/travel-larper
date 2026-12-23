import type { Place, PlaceCategory } from '../models/place.ts'
import { passesFilters } from './placeFilters.ts'

/**
 * The register of places on the profile: the whole library, searched, filtered and sorted, then cut in lines (a
 * country's heading, a place) and in pages of the booklet.
 */

/** How the register is sorted: by country (grouped under their name), by name, or the latest added first. */
export type RegisterSort = 'country' | 'name' | 'recent'

/** What the register is narrowed to: a text, countries and categories (none meaning all), priority, visited ones. */
export type RegisterFilters = {
  search: string
  countries: readonly string[]
  categories: readonly PlaceCategory[]
  mustDo: boolean
  hideVisited: boolean
}

/** Nothing narrowed: the whole library. */
export const NO_REGISTER_FILTERS: RegisterFilters = {
  search: '',
  countries: [],
  categories: [],
  mustDo: false,
  hideVisited: false,
}

/** A line of the register: a country's heading (`continued` on a new page), or a place. */
export type RegisterLine =
  { kind: 'country'; code: string; count: number; continued: boolean } | { kind: 'place'; place: Place }

/** The number of filters on, the search apart. */
export function activeFilterCount({ countries, categories, mustDo, hideVisited }: RegisterFilters): number {
  return countries.length + categories.length + Number(mustDo) + Number(hideVisited)
}

// Case and accents aside: "eglise" finds "Église".
function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
}

function matches(place: Place, search: string): boolean {
  const wanted = folded(search.trim())
  return (
    wanted === '' ||
    [place.name, place.city, place.address].some((text) => text !== undefined && folded(text).includes(wanted))
  )
}

/**
 * The lines of the register for `places` (the library by country, oldest first, as the API gives it): only those
 * passing `filters`, in the `sort` order; by country, under a heading per country, the countries by their name in
 * `language`.
 */
export function registerLines(
  places: readonly Place[],
  filters: RegisterFilters,
  sort: RegisterSort,
  countryName: (code: string) => string,
  language: string,
): RegisterLine[] {
  const kept = places.filter(
    (place) =>
      (filters.countries.length === 0 || filters.countries.includes(place.country)) &&
      passesFilters(place, { ...filters, visibleOnly: false }) &&
      matches(place, filters.search),
  )
  const collator = new Intl.Collator(language, { sensitivity: 'base', numeric: true })
  if (sort === 'name') {
    return kept.toSorted((a, b) => collator.compare(a.name, b.name)).map((place) => ({ kind: 'place', place }))
  }
  if (sort === 'recent') {
    return kept.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)).map((place) => ({ kind: 'place', place }))
  }
  const byCountry = new Map<string, Place[]>()
  for (const place of kept) {
    byCountry.set(place.country, [...(byCountry.get(place.country) ?? []), place])
  }
  const codes = [...byCountry.keys()].toSorted((a, b) => collator.compare(countryName(a), countryName(b)))
  return codes.flatMap((code) => {
    const inCountry = byCountry.get(code) ?? []
    return [
      { kind: 'country', code, count: inCountry.length, continued: false } as const,
      ...inCountry.map((place) => ({ kind: 'place', place }) as const),
    ]
  })
}

/**
 * The lines cut in pages, page `index` holding `capacity(index)` lines (two at least). A country's heading never ends
 * a page: it goes over with its first place; a country going on over a new page gets its heading again there.
 */
export function paginate(lines: readonly RegisterLine[], capacity: (index: number) => number): RegisterLine[][] {
  const pages: RegisterLine[][] = []
  let page: RegisterLine[] = []
  let heading: RegisterLine | null = null
  for (const line of lines) {
    const room = Math.max(2, capacity(pages.length)) - page.length
    if (room === 0 || (line.kind === 'country' && room === 1)) {
      pages.push(page)
      page = heading !== null && line.kind === 'place' ? [{ ...heading, continued: true }] : []
    }
    if (line.kind === 'country') {
      heading = line
    }
    page.push(line)
  }
  pages.push(page)
  return pages
}
