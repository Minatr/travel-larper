import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { AccountStatus, CurrentUser } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

// The globe, under the login and account tags, is loaded on demand in the app: loaded first.
beforeAll(preloadPages)

function userWith(status: AccountStatus, role: CurrentUser['role'] = 'user'): CurrentUser {
  return {
    id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
    displayName: 'Martin B.',
    email: 'martin@example.com',
    status,
    role,
    // Mid-month: November in any time zone.
    activatedAt: '2026-11-15T12:00:00Z',
  }
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

describe('ProfilePage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('opens the booklet of an active account on its passport', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('active'))
    renderAt('/profile')

    expect(await screen.findByRole('heading', { name: 'Passport' })).toBeInTheDocument()
    // The account passport, beside, shows the name too.
    const main = screen.getByRole('main')
    expect(within(main).getByText('Martin B.')).toBeInTheDocument()
    expect(within(main).getByText('Nov 2026')).toBeInTheDocument()
    expect(within(main).getByText('TL 6F1C 2A9E')).toBeInTheDocument()
    const dividers = screen.getByRole('navigation', { name: 'Profile sections' })
    expect(within(dividers).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    expect(within(dividers).getByRole('link', { name: 'Places' })).toHaveAttribute('href', '/profile/places')
  })

  it('shows the figures on the overview: trips, places and countries visited', async () => {
    const place = (id: string, country: string, visited: boolean) => ({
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
    })
    const library = [place('1', 'FR', true), place('2', 'FR', false), place('3', 'PT', false), place('4', 'JP', true)]
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => Promise.resolve(Response.json(url === '/api/places' ? library : userWith('active')))),
    )
    renderAt('/profile')

    const figures = await screen.findByRole('heading', { name: 'In figures' })
    const list = figures.parentElement?.nextElementSibling as HTMLElement
    expect(within(list).getByText('trips').nextElementSibling).toHaveAccessibleName('0')
    expect(await within(list).findByLabelText('4')).toBeInTheDocument()
    // France and Japan: a visited place each.
    expect(within(list).getByText('countries visited').nextElementSibling).toHaveAccessibleName('2')
  })

  it('changes the name from the passport, and says when it is refused', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/account/preferences') {
        const { displayName } = JSON.parse(String(init?.body)) as { displayName: string }
        return Promise.resolve(
          displayName === 'M'
            ? Response.json({ code: 'invalid_display_name', message: '' }, { status: 400 })
            : Response.json({ ...userWith('active'), displayName }),
        )
      }
      return Promise.resolve(Response.json(url === '/api/places' ? [] : userWith('active')))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderAt('/profile')
    const main = await screen.findByRole('main')

    fireEvent.click(await within(main).findByRole('button', { name: 'Change my name' }))
    const field = within(main).getByRole('textbox', { name: 'Name' })
    fireEvent.change(field, { target: { value: 'M' } })
    fireEvent.click(within(main).getByRole('button', { name: 'Save' }))
    expect(await within(main).findByRole('alert')).toHaveTextContent('2 to 30 characters')

    fireEvent.change(field, { target: { value: 'Marty' } })
    fireEvent.click(within(main).getByRole('button', { name: 'Save' }))
    expect(await within(main).findByText('Marty')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/account/preferences', expect.objectContaining({ method: 'PATCH' }))

    // Escape brings the name back, unchanged.
    fireEvent.click(within(main).getByRole('button', { name: 'Change my name' }))
    fireEvent.change(within(main).getByRole('textbox', { name: 'Name' }), { target: { value: 'Other' } })
    fireEvent.keyDown(within(main).getByRole('textbox', { name: 'Name' }), { key: 'Escape' })
    expect(within(main).getByText('Marty')).toBeInTheDocument()
  })

  it('turns the page forward to a later tab, and back to an earlier one', async () => {
    // The places' tab loads the library: an empty one.
    stubFetch(Response.json([]), userWith('active'))
    const router = renderAt('/profile/places')

    const dividers = await screen.findByRole('navigation', { name: 'Profile sections' })
    fireEvent.click(within(dividers).getByRole('link', { name: 'Settings' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile/settings'))
    expect(document.querySelector('.page-turn-next')).not.toBeNull()

    fireEvent.click(within(dividers).getByRole('link', { name: 'Overview' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile'))
    expect(document.querySelector('.page-turn-previous')).not.toBeNull()
  })

  it('goes back to the globe from the cover tab', async () => {
    // The places' tab loads the library: an empty one.
    stubFetch(Response.json([]), userWith('active'))
    const router = renderAt('/profile/places')

    // One tab out of the cover on a computer, one before the dividers on a phone: CSS shows one.
    const [coverTab] = await screen.findAllByRole('link', { name: 'Globe' })
    fireEvent.click(coverTab)

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('sends a visitor to the login page, then back to the same section', async () => {
    stubFetch(new Response(null, { status: 204 }))
    const router = renderAt('/profile/places')

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?redirect=%2Fprofile%2Fplaces')
  })

  it.each(['pending', 'refused', 'suspended'] as const)(
    'sends a %s account to the page telling why',
    async (status) => {
      stubFetch(new Response(null, { status: 204 }), userWith(status))
      const router = renderAt('/profile')

      await waitFor(() => expect(router.state.location.pathname).toBe('/account'))
    },
  )

  it.each([
    ['an admin', 'admin', true],
    ['a user', 'user', false],
  ] as const)('leads %s to the admin panel from the settings: %s', async (_, role, hasAdminLink) => {
    stubFetch(new Response(null, { status: 204 }), userWith('active', role))
    renderAt('/profile/settings')

    const main = await screen.findByRole('main')
    await within(main).findByRole('heading', { name: 'Preferences' })
    expect(within(main).queryByRole('link', { name: 'Administration' }) !== null).toBe(hasAdminLink)
  })

  it('goes back to the globe once logged out from the settings', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('active'))
    const router = renderAt('/profile/settings')

    const main = await screen.findByRole('main')
    fireEvent.click(await within(main).findByRole('button', { name: 'Log out' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})
