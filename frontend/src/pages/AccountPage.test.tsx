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

describe('AccountPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it.each([
    ['pending', 'Pending'],
    ['refused', 'Refused'],
    ['suspended', 'Suspended'],
  ] as const)('stamps a %s account with its status', async (status, stamp) => {
    stubFetch(new Response(null, { status: 204 }), userWith(status))
    renderAt('/account')

    const tag = await screen.findByRole('region', { name: 'Your account' })
    expect(within(tag).getByText(stamp)).toBeInTheDocument()
    expect(within(tag).getByText('bob@example.com')).toBeInTheDocument()
  })

  it('closes on the globe', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('pending'))
    const router = renderAt('/account')

    const tag = await screen.findByRole('region', { name: 'Your account' })
    fireEvent.click(within(tag).getByRole('button', { name: 'Close' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('sends a visitor to the login page, then back here', async () => {
    stubFetch(new Response(null, { status: 204 }))
    const router = renderAt('/account')

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?redirect=/account')
  })

  it('sends an active account to the home page', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('active'))
    const router = renderAt('/account')

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('logs out to the home page', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }), userWith('pending'))
    const router = renderAt('/account')

    const tag = await screen.findByRole('region', { name: 'Your account' })
    fireEvent.click(within(tag).getByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' })
  })

  it('lets a pending account erase its sign-up', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }), userWith('pending'))
    const router = renderAt('/account')

    const tag = await screen.findByRole('region', { name: 'Your account' })
    fireEvent.click(within(tag).getByRole('button', { name: 'Delete my sign-up' }))
    fireEvent.change(within(tag).getByLabelText('Your password, to confirm'), { target: { value: '12345678' } })
    fireEvent.click(within(tag).getByRole('button', { name: 'Delete for good' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(fetchMock).toHaveBeenCalledWith('/api/account', expect.objectContaining({ method: 'DELETE' }))
  })

  it.each(['refused', 'suspended'] as const)('keeps a %s account: the decision holds', async (status) => {
    stubFetch(new Response(null, { status: 204 }), userWith(status))
    renderAt('/account')

    const tag = await screen.findByRole('region', { name: 'Your account' })
    expect(within(tag).queryByRole('button', { name: 'Delete my sign-up' })).toBeNull()
  })
})
