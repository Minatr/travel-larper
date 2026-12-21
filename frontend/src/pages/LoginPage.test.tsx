import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createBrowserRouter, createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { CurrentUser } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

// The globe and the admin panel, loaded on demand in the app: loaded first, for the pages to show at once.
beforeAll(preloadPages)

const user: CurrentUser = {
  id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
  displayName: 'Léa',
  email: 'bob@example.com',
  status: 'active',
  role: 'user',
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

async function fillAndSubmit(email: string, password: string) {
  fireEvent.change(await screen.findByLabelText('Email'), {
    target: { value: email },
  })
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: password },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
}

describe('LoginPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('logs in, then opens the page it was asked for', async () => {
    const fetchMock = stubFetch(Response.json(user))
    const router = renderAt('/login?redirect=/does-not-exist')

    await fillAndSubmit('bob@example.com', '12345678')

    expect(await screen.findByRole('button', { name: 'Account: Léa' })).toBeInTheDocument()
    expect(screen.getByText('You are logged in.')).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe('/does-not-exist'))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'bob@example.com',
          password: '12345678',
        }),
      }),
    )
  })

  it('opens the account page for an account that is not active, whatever the redirect', async () => {
    stubFetch(Response.json({ ...user, status: 'pending' }))
    const router = renderAt('/login?redirect=/status')

    await fillAndSubmit('bob@example.com', '12345678')

    expect(await screen.findByRole('region', { name: 'Your account' })).toHaveTextContent('Pending')
    expect(router.state.location.pathname).toBe('/account')
  })

  it('ignores a redirect to another site', async () => {
    stubFetch(Response.json(user))
    const router = renderAt('/login?redirect=//evil.example')

    await fillAndSubmit('bob@example.com', '12345678')

    await screen.findByRole('button', { name: 'Account: Léa' })
    // The login page leaves once the user is known, in an effect: a moment after the account shows.
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it.each([
    ['invalid_credentials', 401, 'The email or the password is incorrect.'],
    ['rate_limited', 429, 'Too many attempts. Please try again later.'],
    ['internal_error', 500, 'Something went wrong. Please try again.'],
  ])('shows the message for %s', async (code, status, message) => {
    stubFetch(Response.json({ code, message: '' }, { status }))
    renderAt('/login')

    await fillAndSubmit('bob@example.com', 'wrong-password')

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('tells the user when the server cannot be reached', async () => {
    stubFetch(new Error('offline'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderAt('/login')

    await fillAndSubmit('bob@example.com', '12345678')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The server cannot be reached. Check your connection and try again.',
    )
  })

  it('sends the email without the spaces around it', async () => {
    const fetchMock = stubFetch(Response.json(user))
    renderAt('/login')

    await fillAndSubmit(' bob@example.com ', '12345678')

    await screen.findByRole('button', { name: 'Account: Léa' })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/login',
      expect.objectContaining({ body: JSON.stringify({ email: 'bob@example.com', password: '12345678' }) }),
    )
  })

  it('tells to write to the admin when the password is forgotten, until it can be reset by email', async () => {
    stubFetch(new Response(null, { status: 204 }))
    renderAt('/login')

    fireEvent.click(await screen.findByRole('button', { name: 'Forgot your password?' }))

    expect(screen.getByText('Write to the admin to reset it.')).toBeVisible()
  })

  it('sends a logged-in user on to the page asked for', async () => {
    stubFetch(new Response(null, { status: 204 }), user)
    const router = renderAt('/login?redirect=/does-not-exist')

    await screen.findByRole('button', { name: 'Account: Léa' })

    expect(router.state.location.pathname).toBe('/does-not-exist')
  })

  it('closes with Escape, back to the page before', async () => {
    stubFetch(new Response(null, { status: 204 }))
    const router = renderAt('/does-not-exist')
    fireEvent.click(await screen.findByRole('link', { name: 'Log in' }))
    await screen.findByRole('heading', { name: 'Log in' })

    fireEvent.keyDown(window, { key: 'Escape' })

    await screen.findByRole('heading', { name: 'Page not found' })
    expect(router.state.location.pathname).toBe('/does-not-exist')
  })

  it('puts the globe behind out of reach, keyboard included', async () => {
    stubFetch(new Response(null, { status: 204 }))
    renderAt('/login')

    await screen.findByRole('heading', { name: 'Log in' })

    // Inert: out of reach of Tab and of screen readers.
    expect(screen.getByRole('combobox', { name: 'Search for a country' }).closest('[inert]')).not.toBeNull()
  })

  it('closes to the globe when opened from its URL', async () => {
    stubFetch(new Response(null, { status: 204 }))
    const router = renderAt('/login')

    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))

    expect(router.state.location.pathname).toBe('/')
  })

  // The sign-up page replaces the login page in the history: going back would leave the app.
  it('closes to the globe after turning to the sign-up page, when opened from its URL', async () => {
    stubFetch(new Response(null, { status: 204 }))
    window.history.replaceState(null, '', '/login')
    // A browser router, which keeps each page's position in the history as the app does.
    const router = createBrowserRouter(routes)
    try {
      render(<RouterProvider router={router} />)

      fireEvent.click(await screen.findByRole('link', { name: 'Create an account' }))
      await screen.findByRole('heading', { name: 'Create an account' })
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))

      expect(router.state.location.pathname).toBe('/')
    } finally {
      router.dispose()
      // The next tests use memory routers: no history state left behind.
      window.history.replaceState(null, '', '/')
    }
  })
})

describe('header account action', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  // On a page that calls nothing else: the status page would also ask the API's health.
  it('offers to log in to a visitor, coming back to the page left', async () => {
    stubFetch(new Response(null, { status: 204 }))
    renderAt('/does-not-exist')

    expect(await screen.findByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/login?redirect=%2Fdoes-not-exist',
    )
  })

  // The account passport opens on a click too: jsdom has no pointer to rest on it.
  async function logOut() {
    fireEvent.click(await screen.findByRole('button', { name: 'Account: Léa' }))
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  }

  it('shows the initial of a logged-in user', async () => {
    stubFetch(new Response(null, { status: 204 }), user)
    renderAt('/does-not-exist')

    expect(await screen.findByRole('button', { name: 'Account: Léa' })).toHaveTextContent('L')
  })

  it('logs a user out', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 204 }), user)
    renderAt('/does-not-exist')

    await logOut()

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByText('You are logged out.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', {
      method: 'POST',
    })
  })

  it('logs a user out even when the server fails', async () => {
    stubFetch(Response.json({ code: 'internal_error', message: '' }, { status: 500 }), user)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderAt('/does-not-exist')

    await logOut()

    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
  })
})
