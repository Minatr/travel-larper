import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { PlaceRegister } from '../components/PlaceRegister.tsx'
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

const LIBRARY = [
  place('1', 'FR', 'Orsay', { city: 'Paris' }),
  place('2', 'FR', 'Sainte-Chapelle', { city: 'Paris', visited: true }),
  place('3', 'PT', 'Belém', { city: 'Lisbonne' }),
]

// The API: the user, their library, and the change of a place answered with the place changed.
function stubApi(library: Place[] | Error = LIBRARY) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url === ME_URL) {
      return Promise.resolve(Response.json(USER))
    }
    if (url === '/api/places') {
      return library instanceof Error ? Promise.reject(library) : Promise.resolve(Response.json(library))
    }
    if (url.startsWith('/api/places/') && init?.method === 'PATCH') {
      const id = url.split('/').pop()
      const changed = LIBRARY.find((each) => each.id === id)
      return Promise.resolve(Response.json({ ...changed, ...(JSON.parse(String(init.body)) as object) }))
    }
    return Promise.resolve(Response.json({ code: 'not_found', message: '' }, { status: 404 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function openRegister() {
  const router = createMemoryRouter(routes, { initialEntries: ['/profile/places'] })
  render(<RouterProvider router={router} />)
  const main = await screen.findByRole('main')
  await within(main).findByRole('heading', { name: 'My places' })
  return { router, main }
}

describe('places register', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('lists the whole library by country', async () => {
    stubApi()
    const { main } = await openRegister()

    expect(await within(main).findByText('France · 2')).toBeInTheDocument()
    expect(within(main).getByText('Portugal · 1')).toBeInTheDocument()
    expect(within(main).getByText('3 places · 1 visited')).toBeInTheDocument()
    expect(within(main).getByRole('checkbox', { name: 'Sainte-Chapelle visited' })).toBeChecked()
  })

  it('ticks a place visited and saves it', async () => {
    const fetchMock = stubApi()
    const { main } = await openRegister()

    fireEvent.click(await within(main).findByRole('checkbox', { name: 'Orsay visited' }))

    await waitFor(() => expect(within(main).getByRole('checkbox', { name: 'Orsay visited' })).toBeChecked())
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/places/1',
      expect.objectContaining({ method: 'PATCH', body: '{"visited":true}' }),
    )
  })

  it('searches the places, case and accents aside', async () => {
    stubApi()
    const { main } = await openRegister()

    fireEvent.change(await within(main).findByRole('searchbox', { name: 'Search a place, a town' }), {
      target: { value: 'belem' },
    })

    expect(within(main).getByRole('button', { name: 'Belém' })).toBeInTheDocument()
    expect(within(main).queryByRole('button', { name: 'Orsay' })).toBeNull()
  })

  it('opens a place on its country map after asking', async () => {
    stubApi()
    // The register alone, the country page standing in: its map would load files these tests do not serve.
    const router = createMemoryRouter(
      [
        { path: '/profile/places', element: <PlaceRegister /> },
        { path: '/countries/:code', element: <p>Country map</p> },
      ],
      { initialEntries: ['/profile/places'] },
    )
    render(<RouterProvider router={router} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Belém' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open the map' }))

    expect(await screen.findByText('Country map')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/countries/PT')
    expect(router.state.location.search).toBe('?place=3')
  })

  it('invites to add places when there is none', async () => {
    stubApi([])
    const { main } = await openRegister()

    expect(await within(main).findByText(/You have no place yet/)).toBeInTheDocument()
  })

  it('offers to try again when the library does not load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubApi(new Error('offline'))
    const { main } = await openRegister()

    expect(await within(main).findByRole('alert')).toHaveTextContent('Your places could not be loaded.')
    expect(within(main).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
