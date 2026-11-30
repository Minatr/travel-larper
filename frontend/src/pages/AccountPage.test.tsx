import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AccountStatus, CurrentUser } from '../models/auth.ts'
import { routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

function userWith(status: AccountStatus): CurrentUser {
  return { id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60', email: 'bob@example.com', status, role: 'user' }
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

describe('AccountPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it.each([
    ['pending', 'Account pending approval', 'Pending'],
    ['refused', 'Account refused', 'Refused'],
    ['suspended', 'Account suspended', 'Suspended'],
  ] as const)('tells a %s account why it is blocked', async (status, title, badge) => {
    stubFetch(new Response(null, { status: 204 }), userWith(status))
    renderAt('/account')

    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: badge })).toHaveAttribute('href', '/account')
  })

  it('sends a visitor to the login page, then back here', async () => {
    stubFetch(new Response(null, { status: 204 }))
    const router = renderAt('/account')

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?redirect=/account')
  })

  it('sends an active account to the home page, with no status badge', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('active'))
    const router = renderAt('/account')

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    await screen.findByRole('button', { name: 'Log out' })
    expect(screen.queryByRole('link', { name: 'Pending' })).not.toBeInTheDocument()
  })

  it('logs out to the home page', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }), userWith('pending'))
    const router = renderAt('/account')

    // The header has its own log out button.
    const card = await screen.findByRole('region', { name: 'Account pending approval' })
    fireEvent.click(within(card).getByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' })
  })
})
