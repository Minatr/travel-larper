import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { CurrentUser, TwoFactorState } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

// The globe and the admin panel, loaded on demand in the app: loaded first, for the pages to show at once.
beforeAll(preloadPages)

const ME_URL = '/api/auth/me'

function adminWith(twoFactor: TwoFactorState): CurrentUser {
  return {
    id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
    displayName: 'Admin',
    email: 'admin@example.com',
    status: 'active',
    role: 'admin',
    twoFactor,
  }
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

// Answers GET /api/auth/me with the next user of `me` (the last one once used up), and the other URLs from `answers`.
function stubApi(me: CurrentUser[], answers: Record<string, () => Response> = {}) {
  const fetchMock = vi.fn((url: string) => {
    if (url === ME_URL) {
      return Promise.resolve(Response.json(me.length > 1 ? me.shift() : me[0]))
    }
    const answer = answers[url]
    return Promise.resolve(answer ? answer() : new Response(null, { status: 404 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function enterCode(code: string, submit: string) {
  fireEvent.change(screen.getByLabelText('Code from the app'), { target: { value: code } })
  fireEvent.click(screen.getByRole('button', { name: submit }))
}

describe('AdminPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("opens the admin panel to a verified admin, linked from the header's account menu", async () => {
    stubApi([adminWith('verified')])
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Administration' })).toBeInTheDocument()
    // The account button opens a menu (Radix): with the keyboard, as jsdom has no pointer events.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Account: Admin' }), { key: 'Enter' })
    expect(await screen.findByRole('menuitem', { name: 'Administration' })).toHaveAttribute('href', '/admin')
  })

  it('shows the not found page to a user who is not an admin, with no admin link', async () => {
    stubFetch(new Response(null, { status: 204 }), {
      id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
      displayName: 'Bob',
      email: 'bob@example.com',
      status: 'active',
      role: 'user',
    })
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Account: Bob' }), { key: 'Enter' })
    await screen.findByRole('menuitem', { name: 'Log out' })
    expect(screen.queryByRole('menuitem', { name: 'Administration' })).not.toBeInTheDocument()
  })

  it('sends a visitor to the login page, then back to the same section', async () => {
    stubFetch(new Response(null, { status: 204 }))
    const router = renderAt('/admin/accounts')

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?redirect=%2Fadmin%2Faccounts')
  })

  it('opens on the overview, with its sections bar and the way back to the globe', async () => {
    stubApi([adminWith('verified')])
    renderAt('/admin')

    const sections = await screen.findByRole('navigation', { name: 'Sections' })
    expect(within(sections).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    expect(within(sections).getByRole('link', { name: 'Accounts' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Back to the globe' })).toHaveAttribute('href', '/')
  })

  it('keeps the way back to the globe on the code screen, without the sections', async () => {
    stubApi([adminWith('required')])
    renderAt('/admin')

    await screen.findByRole('heading', { name: 'Two-factor authentication' })
    expect(screen.getByRole('link', { name: 'Back to the globe' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument()
  })

  it('tells an admin without two-factor authentication to have it set up on the server', async () => {
    stubApi([adminWith('not_enrolled')])
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Two-factor authentication not set up' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Code from the app')).not.toBeInTheDocument()
  })

  it('asks an enrolled admin for a code, then opens the panel', async () => {
    const fetchMock = stubApi([adminWith('required')], {
      '/api/auth/totp/verify': () => new Response(null, { status: 204 }),
    })
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
    // The code is the only thing to do here: the cursor is already in its field.
    expect(screen.getByLabelText('Code from the app')).toHaveFocus()
    // The page reloads the user when it opens: answering after the code, it would bring back the old state.
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url === ME_URL)).toHaveLength(2))
    enterCode('123456', 'Open the admin panel')

    expect(await screen.findByRole('navigation', { name: 'Sections' })).toBeInTheDocument()
  })

  it('tells the admin when the code is wrong', async () => {
    stubApi([adminWith('required')], {
      '/api/auth/totp/verify': () => Response.json({ code: 'invalid_two_factor_code', message: '' }, { status: 400 }),
    })
    renderAt('/admin')

    await screen.findByRole('heading', { name: 'Two-factor authentication' })
    enterCode('123456', 'Open the admin panel')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This code is incorrect or already used. Wait for the next one.',
    )
  })

  it('asks for a new code when the verification expired since the app loaded', async () => {
    stubApi([adminWith('verified'), adminWith('required')])
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
  })
})
