import type { Place } from '../models/place.ts'

/** A country of the user's library: their places there, and those visited. */
export type CountryVisit = { code: string; places: number; visitedPlaces: number }

/** Whether the user has been to a country: one of its places is visited. */
export function isVisited(visit: CountryVisit): boolean {
  return visit.visitedPlaces > 0
}

/** The countries of the library, `places` counted by country. */
export function countryVisits(places: readonly Place[]): CountryVisit[] {
  const byCode = new Map<string, CountryVisit>()
  for (const place of places) {
    const visit = byCode.get(place.country) ?? { code: place.country, places: 0, visitedPlaces: 0 }
    visit.places += 1
    visit.visitedPlaces += place.visited ? 1 : 0
    byCode.set(place.country, visit)
  }
  return [...byCode.values()]
}

/** The order of the countries' register: by name, or the most places first. */
export type CountrySort = 'name' | 'places'

/**
 * The register of the countries: those visited, then those only planned (places to visit there), each in the `sort`
 * order. `name` gives a country's name in `language`; ties go by name.
 */
export function countryRegister(
  visits: readonly CountryVisit[],
  sort: CountrySort,
  name: (code: string) => string,
  language: string,
): { visited: CountryVisit[]; planned: CountryVisit[] } {
  const byName = (a: CountryVisit, b: CountryVisit) => name(a.code).localeCompare(name(b.code), language)
  const order = sort === 'name' ? byName : (a: CountryVisit, b: CountryVisit) => b.places - a.places || byName(a, b)
  const sorted = visits.toSorted(order)
  return { visited: sorted.filter(isVisited), planned: sorted.filter((visit) => !isVisited(visit)) }
}
