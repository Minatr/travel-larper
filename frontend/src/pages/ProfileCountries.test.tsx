import { fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { CurrentUser } from '../models/auth.ts'
import type { Place } from '../models/place.ts'
import { preloadPages, routes } from '../routes.ts'
import { ME_URL } from '../test/fetch.ts'

beforeAll(preloadPages)

const USER: CurrentUser = {
  id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
  displayName: 'Martin B.',
  email: 'martin@example.com',
  status: 'active',
  role: 'user',
}

// A square country at `longitude`: enough for the world map to draw something.
function shape(code: string, longitude: number) {
  return {
    type: 'Feature',
    properties: { code, colorGroup: 1 },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [longitude, 40],
          [longitude + 5, 40],
          [longitude + 5, 45],
          [longitude, 40],
        ],
      ],
    },
  }
}

const SHAPES = {
  type: 'FeatureCollection',
  features: [shape('FR', 0), shape('PT', -9), shape('CA', -100)],
}

function place(id: string, country: string, visited: boolean): Place {
  return {
    id,
    country,
    name: `Place ${id}`,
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

// France and Canada visited (one place each), Portugal only planned.
const LIBRARY = [
  place('1', 'FR', true),
  place('2', 'FR', false),
  place('3', 'PT', false),
  place('4', 'PT', false),
  place('5', 'CA', true),
]

// The API: the user, their library and the globe's shapes.
function stubApi(library: Place[] | Error = LIBRARY) {
  const fetchMock = vi.fn((url: string) => {
    if (url === ME_URL) {
      return Promise.resolve(Response.json(USER))
    }
    if (url === '/geo/countries.json') {
      return Promise.resolve(Response.json(SHAPES))
    }
    if (url === '/api/places') {
      return library instanceof Error ? Promise.reject(library) : Promise.resolve(Response.json(library))
    }
    // The country page opened from the register: no place there.
    if (url.startsWith('/api/places?country=')) {
      return Promise.resolve(Response.json([]))
    }
    return Promise.resolve(Response.json({ code: 'not_found', message: '' }, { status: 404 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function openCountries() {
  const router = createMemoryRouter(routes, { initialEntries: ['/profile/countries'] })
  render(<RouterProvider router={router} />)
  const main = await screen.findByRole('main')
  await within(main).findByRole('heading', { name: 'My countries' })
  return { router, main }
}

describe('countries register', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('lists the countries visited, then those planned, beside the world map', async () => {
    stubApi()
    const { main } = await openCountries()

    const visited = await within(main).findByRole('region', { name: 'Visited · 2' })
    expect(
      within(visited)
        .getAllByRole('listitem')
        .map((line) => line.textContent),
    ).toEqual([expect.stringContaining('Canada1/1 place visited'), expect.stringContaining('France1/2 places visited')])
    const planned = within(main).getByRole('region', { name: 'To visit · 1' })
    expect(within(planned).getByRole('listitem')).toHaveTextContent('Portugal0/2 places visited')
    expect(within(main).getByText('2 visited · 1 planned')).toBeInTheDocument()
    // The figures under the map (a computer only): 2 of the 5 places visited.
    expect(within(main).getByText('2/5')).toBeInTheDocument()
    expect(within(main).getByRole('img', { name: 'World map: 2 countries visited, 1 planned' })).toBeInTheDocument()
  })

  it('sorts by the number of places', async () => {
    stubApi()
    const { main } = await openCountries()

    fireEvent.click(await within(main).findByRole('button', { name: 'Most places' }))

    const visited = within(main).getByRole('region', { name: 'Visited · 2' })
    expect(within(visited).getAllByRole('listitem')[0]).toHaveTextContent('France')
  })

  it('opens the map of a country after asking', async () => {
    stubApi()
    const { router, main } = await openCountries()

    fireEvent.click(await within(main).findByRole('button', { name: 'Portugal' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open the map' }))

    expect(router.state.location.pathname).toBe('/countries/PT')
  })

  it('says when there is no country yet', async () => {
    stubApi([])
    const { main } = await openCountries()

    expect(await within(main).findByText(/No country yet/)).toBeInTheDocument()
  })

  it('says when the countries cannot be loaded, and tries again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubApi(new Error('offline'))
    const { main } = await openCountries()

    expect(await within(main).findByRole('alert')).toHaveTextContent('Your countries could not be loaded.')

    stubApi()
    fireEvent.click(within(main).getByRole('button', { name: 'Try again' }))
    expect(await within(main).findByRole('region', { name: 'Visited · 2' })).toBeInTheDocument()
  })
})
