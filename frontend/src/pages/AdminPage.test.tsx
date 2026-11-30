import { render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CurrentUser } from '../models/auth.ts'
import { routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

function userWith(role: CurrentUser['role']): CurrentUser {
  return { id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60', email: 'bob@example.com', status: 'active', role }
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

describe('AdminPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('opens the admin panel to an admin, linked from the header', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('admin'))
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Administration' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin')
  })

  it('shows the not found page to a user who is not an admin, with no admin link', async () => {
    stubFetch(new Response(null, { status: 204 }), userWith('user'))
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Administration' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('sends a visitor to the login page, then back here', async () => {
    stubFetch(new Response(null, { status: 204 }))
    const router = renderAt('/admin')

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?redirect=/admin')
  })
})
