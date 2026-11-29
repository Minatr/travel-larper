import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CurrentUser, TwoFactorState } from '../models/auth.ts'
import { routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

const ME_URL = '/api/auth/me'

function adminWith(twoFactor: TwoFactorState): CurrentUser {
  return {
    id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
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

  it('opens the admin panel to a verified admin, linked from the header', async () => {
    stubApi([adminWith('verified')])
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Administration' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Administration' })).toHaveAttribute('href', '/admin')
  })

  it('shows the not found page to a user who is not an admin, with no admin link', async () => {
    stubFetch(new Response(null, { status: 204 }), {
      id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
      email: 'bob@example.com',
      status: 'active',
      role: 'user',
    })
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument()
  })

  it('sends a visitor to the login page, then back here', async () => {
    stubFetch(new Response(null, { status: 204 }))
    const router = renderAt('/admin')

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?redirect=/admin')
  })

  it('enrolls an admin, then opens the panel', async () => {
    const fetchMock = stubApi([adminWith('not_enrolled')], {
      '/api/auth/totp/enrollment': () =>
        Response.json({
          secret: 'JBSWY3DPEHPK3PXP',
          otpauthUri: 'otpauth://totp/x',
          qrCode: 'data:image/png;base64,x',
        }),
      '/api/auth/totp/enrollment/confirm': () => new Response(null, { status: 204 }),
    })
    renderAt('/admin')

    fireEvent.click(await screen.findByRole('button', { name: 'Set it up' }))
    expect(await screen.findByRole('img', { name: 'QR code to scan with your authenticator app' })).toBeInTheDocument()
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument()
    enterCode('123456', 'Enable')

    expect(await screen.findByRole('heading', { name: 'Administration' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/totp/enrollment/confirm',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ code: '123456' }) }),
    )
  })

  it('asks an enrolled admin for a code, then opens the panel', async () => {
    stubApi([adminWith('required')], { '/api/auth/totp/verify': () => new Response(null, { status: 204 }) })
    renderAt('/admin')

    expect(await screen.findByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
    enterCode('123456', 'Open the admin panel')

    expect(await screen.findByRole('heading', { name: 'Administration' })).toBeInTheDocument()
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
