import { describe, expect, it } from 'vitest'

import type { Place } from '../models/place.ts'
import { type CountryVisit, countryRegister, countryVisits, isVisited } from './countryVisits.ts'

const NAMES: Record<string, string> = { ES: 'Espagne', FR: 'France', JP: 'Japon', PT: 'Portugal' }
const name = (code: string) => NAMES[code]

function visit(code: string, places: number, visitedPlaces: number): CountryVisit {
  return { code, places, visitedPlaces }
}

function place(country: string, visited: boolean): Place {
  return {
    id: `${country}-${String(visited)}-${String(Math.random())}`,
    country,
    name: 'Place',
    category: 'visit',
    mustDo: false,
    visited,
    latitude: 0,
    longitude: 0,
    paymentMethods: [],
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  }
}

describe('countryVisits', () => {
  it('counts the places of each country, and those visited', () => {
    const visits = countryVisits([place('FR', true), place('PT', false), place('FR', false)])

    expect(visits).toEqual([visit('FR', 2, 1), visit('PT', 1, 0)])
  })
})

describe('isVisited', () => {
  it('counts a country with a visited place', () => {
    expect(isVisited(visit('FR', 3, 1))).toBe(true)
    expect(isVisited(visit('PT', 2, 0))).toBe(false)
  })
})

describe('countryRegister', () => {
  const visits = [visit('PT', 2, 0), visit('FR', 3, 1), visit('JP', 5, 0), visit('ES', 1, 1)]

  it('puts the visited countries first, then the planned ones, by name', () => {
    const register = countryRegister(visits, 'name', name, 'fr')

    expect(register.visited.map(({ code }) => code)).toEqual(['ES', 'FR'])
    expect(register.planned.map(({ code }) => code)).toEqual(['JP', 'PT'])
  })

  it('sorts by places, most first, ties by name', () => {
    const tied = [visit('FR', 3, 1), visit('ES', 3, 2), visit('JP', 5, 0), visit('PT', 2, 0)]
    const register = countryRegister(tied, 'places', name, 'fr')

    expect(register.visited.map(({ code }) => code)).toEqual(['ES', 'FR'])
    expect(register.planned.map(({ code }) => code)).toEqual(['JP', 'PT'])
  })
})
