import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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

// The menu (Radix) opens with the keyboard: jsdom has no pointer events.
async function openMenu(name: string) {
  fireEvent.keyDown(await screen.findByRole('button', { name }), { key: 'Enter' })
}

describe('AccountButton', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows no status for an active account', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('active'))
    renderAt('/')

    await openMenu('Account: Bob')

    expect(await screen.findByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
    expect(screen.getAllByRole('menuitem')).toHaveLength(1)
  })

  it.each([
    ['pending', 'Account pending'],
    ['refused', 'Account refused'],
    ['suspended', 'Account suspended'],
  ] as const)('leads a %s account to its page', async (status, line) => {
    stubFetch(new Response(null, { status: 204 }), userWith(status))
    const router = renderAt('/')

    await openMenu(`Account: Bob, ${line}`)
    fireEvent.click(await screen.findByRole('menuitem', { name: line }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/account'))
  })

  it('stays on a country page once logged out', async () => {
    // Only the menu is under test: the country page's map and places, answered empty, fail to load.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubFetch(new Response(null, { status: 204 }), userWith('active'))
    const router = renderAt('/countries/FR')

    await openMenu('Account: Bob')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }))

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/countries/FR')
  })
})
