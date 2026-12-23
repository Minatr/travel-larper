import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { AccountStatus, CurrentUser } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

// The globe and the admin panel, loaded on demand in the app: loaded first, for the pages to show at once.
beforeAll(preloadPages)

function userWith(status: AccountStatus): CurrentUser {
  return {
    id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
    displayName: 'Bob',
    email: 'bob@example.com',
    status,
    role: 'user',
  }
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

describe('AccountButton', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('opens the passport of an active account, and closes it on Escape', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('active'))
    renderAt('/')

    const edge = await screen.findByRole('button', { name: 'Account: Bob' })
    expect(edge).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(edge)

    expect(edge).toHaveAttribute('aria-expanded', 'true')
    const passport = screen.getByRole('navigation', { name: 'Passport' })
    expect(within(passport).getByRole('link', { name: 'My profile' })).toHaveAttribute('href', '/profile')
    expect(within(passport).getByRole('link', { name: 'My places' })).toHaveAttribute('href', '/profile/places')
    expect(within(passport).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/profile/settings')
    expect(within(passport).queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument()

    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(edge).toHaveAttribute('aria-expanded', 'false')
    expect(edge).toHaveFocus()
  })

  it('closes the passport once a line is chosen', async () => {
    // The countries' page it opens loads the library: none.
    stubFetch(Response.json([]), userWith('active'))
    const router = renderAt('/does-not-exist')

    const edge = await screen.findByRole('button', { name: 'Account: Bob' })
    fireEvent.click(edge)
    fireEvent.click(screen.getByRole('link', { name: 'Visited countries' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/profile/countries'))
    expect(edge).toHaveAttribute('aria-expanded', 'false')
  })

  it.each([
    ['pending', 'Account pending'],
    ['refused', 'Account refused'],
    ['suspended', 'Account suspended'],
  ] as const)('opens a shorter passport for a %s account, leading to its page', async (status, line) => {
    stubFetch(new Response(null, { status: 204 }), userWith(status))
    const router = renderAt('/')

    fireEvent.click(await screen.findByRole('button', { name: `Account: Bob, ${line}` }))
    const passport = screen.getByRole('navigation', { name: 'Passport' })
    // No profile before an admin's approval: none of its sections.
    expect(within(passport).queryByRole('link', { name: 'My places' })).not.toBeInTheDocument()
    expect(within(passport).getByRole('button', { name: 'Log out' })).toBeInTheDocument()
    fireEvent.click(within(passport).getByRole('link', { name: line }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/account'))
  })

  it('stays on a country page once logged out', async () => {
    // Only the menu is under test: the country page's map and places, answered empty, fail to load.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubFetch(new Response(null, { status: 204 }), userWith('active'))
    const router = renderAt('/countries/FR')

    fireEvent.click(await screen.findByRole('button', { name: 'Account: Bob' }))
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/countries/FR')
  })
})
