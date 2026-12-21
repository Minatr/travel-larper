import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { AuthLinkState } from '../lib/authLinkState.ts'
import type { CurrentUser } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

// The globe and the admin panel, loaded on demand in the app: loaded first, for the pages to show at once.
beforeAll(preloadPages)

const user: CurrentUser = {
  id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
  displayName: 'Léa',
  email: 'lea@example.com',
  status: 'active',
  role: 'user',
}

const FRANCE_MAP_URL = '/geo/maps/FR.json'
const PLACES_URL = '/api/places'
const overFrance: AuthLinkState = { over: { code: 'FR', territory: null } }

// The country page of France, drawn by GlobePage. The test countries file is empty, so the page says it does not
// exist: enough to see whether it stays mounted under a tag.
function countryPageHeading(): HTMLElement {
  return screen.getByRole('heading', { name: 'Page not found', hidden: true })
}

function renderAt(...entries: (string | { pathname: string; search?: string; state?: unknown })[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries, initialIndex: entries.length - 1 })
  render(<RouterProvider router={router} />)
  return router
}

function mapDownloads(fetchMock: ReturnType<typeof stubFetch>): number {
  return fetchMock.mock.calls.filter(([url]) => url === FRANCE_MAP_URL).length
}

describe('a tag over a country page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('opens over the country page, which stays as it was and out of reach', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 404 }))
    const router = renderAt('/countries/FR')
    const heading = await screen.findByRole('heading', { name: 'Page not found' })

    await router.navigate('/login?redirect=%2Fcountries%2FFR', { state: overFrance })

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(countryPageHeading()).toBe(heading)
    expect(heading.closest('[inert]')).not.toBeNull()
    expect(mapDownloads(fetchMock)).toBe(1)
    // No account button over the tag: it already is the login.
    expect(screen.getByRole('link', { name: 'Log in', hidden: true }).closest('nav')).toHaveAttribute('inert')
  })

  it('goes back to the country page on Escape, not to the globe', async () => {
    stubFetch(new Response(null, { status: 404 }))
    const router = renderAt('/countries/FR', { pathname: '/login', state: overFrance })
    const heading = await screen.findByRole('heading', { name: 'Page not found', hidden: true })

    fireEvent.keyDown(window, { key: 'Escape' })

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/countries/FR'))
    expect(screen.queryByRole('heading', { name: 'Log in' })).not.toBeInTheDocument()
    expect(countryPageHeading()).toBe(heading)
    expect(heading.closest('[inert]')).toBeNull()
  })

  it('goes back to the country page when opened from its URL, with the page behind', async () => {
    stubFetch(new Response(null, { status: 404 }))
    const router = renderAt({ pathname: '/login', state: { over: { code: 'FR', territory: 'french-guiana' } } })
    await screen.findByRole('heading', { name: 'Log in' })

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/countries/FR'))
    expect(router.state.location.search).toBe('?territory=french-guiana')
  })

  it('keeps the country page behind from the login to the sign-up page', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 404 }))
    const router = renderAt('/countries/FR', { pathname: '/login', state: overFrance })
    const heading = await screen.findByRole('heading', { name: 'Page not found', hidden: true })

    fireEvent.click(await screen.findByRole('link', { name: 'Create an account' }))

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/register'))
    expect(router.state.location.state).toEqual({ turn: true, over: { code: 'FR', territory: null } })
    expect(countryPageHeading()).toBe(heading)
    expect(mapDownloads(fetchMock)).toBe(1)
  })

  it('logs in back onto the country page, still the same', async () => {
    const fetchMock = stubFetch(Response.json(user))
    // Logged in, the page asks for the user's places in France: none.
    const answer = fetchMock.getMockImplementation()
    fetchMock.mockImplementation((url: string) =>
      url.startsWith(PLACES_URL) || answer === undefined ? Promise.resolve(Response.json([])) : answer(url),
    )
    const router = renderAt('/countries/FR', {
      pathname: '/login',
      search: '?redirect=%2Fcountries%2FFR',
      state: overFrance,
    })
    const heading = await screen.findByRole('heading', { name: 'Page not found', hidden: true })

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'lea@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '12345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/countries/FR'))
    expect(countryPageHeading()).toBe(heading)
    expect(mapDownloads(fetchMock)).toBe(1)
  })

  it('opens the account tag over the country page for an account that is not active', async () => {
    stubFetch(Response.json({ ...user, status: 'pending' }))
    const router = renderAt({ pathname: '/login', search: '?redirect=%2Fcountries%2FFR', state: overFrance })
    await screen.findByRole('heading', { name: 'Log in' })

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'lea@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '12345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('region', { name: 'Your account' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/account')
    expect(countryPageHeading()).toBeInTheDocument()
  })

  it.each([
    ['without a country behind', undefined],
    ['with a country that has no map', { over: { code: 'AQ', territory: null } }],
    ['with a code that is no country code', { over: { code: '../admin', territory: null } }],
    ['with a state of another shape', { over: 'FR' }],
  ])('opens over the globe alone %s', async (_, state) => {
    stubFetch(new Response(null, { status: 404 }))
    renderAt({ pathname: '/login', state })

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Page not found', hidden: true })).not.toBeInTheDocument()
  })
})

describe('a country opened from its URL', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('builds the globe on the way back to it', async () => {
    stubFetch(new Response(null, { status: 404 }))
    const router = renderAt('/countries/FR')
    await screen.findByRole('heading', { name: 'Page not found' })

    expect(screen.queryByRole('region', { name: 'World globe' })).not.toBeInTheDocument()

    await router.navigate('/')

    expect(await screen.findByRole('region', { name: 'World globe' })).toBeInTheDocument()
  })
})
