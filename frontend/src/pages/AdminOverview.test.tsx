import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { AdminAccount, AdminOverview } from '../models/admin.ts'
import type { CurrentUser } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'

// The globe and the admin panel, loaded on demand in the app: loaded first, for the pages to show at once.
beforeAll(preloadPages)

const admin: CurrentUser = {
  id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
  displayName: 'Admin',
  email: 'admin@example.com',
  status: 'active',
  role: 'admin',
  twoFactor: 'verified',
}

const lea: AdminAccount = {
  id: 'id-lea',
  email: 'lea@example.com',
  displayName: 'Léa',
  status: 'pending',
  role: 'user',
  createdAt: '2026-12-04T12:00:00Z',
  statusChangedAt: '2026-12-04T12:00:00Z',
}

const counts = { pending: 1, active: 4, suspended: 0, refused: 0 }

const busyDay: AdminOverview = {
  pendingAccounts: 1,
  oldestPendingSignupAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  failingServices: [
    {
      service: 'wikivoyage',
      failures: 12,
      lastError: { at: new Date(Date.now() - 60 * 60 * 1000).toISOString(), kind: 'timeout' },
    },
  ],
  lastDay: { signups: 2, requests: { ok: 10, cacheHit: 30, failed: 12, rateLimited: 0 } },
}

const quietDay: AdminOverview = {
  pendingAccounts: 0,
  failingServices: [],
  lastDay: { signups: 0, requests: { ok: 0, cacheHit: 0, failed: 0, rateLimited: 0 } },
}

// Answers GET /api/auth/me with the admin, and the other URLs from `answers` (404 when missing).
function stubApi(answers: Record<string, () => Response>) {
  const fetchMock = vi.fn((url: string) => {
    if (url === '/api/auth/me') {
      return Promise.resolve(Response.json(admin))
    }
    const answer = answers[url]
    return Promise.resolve(answer ? answer() : Response.json({ code: 'not_found', message: '' }, { status: 404 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

describe('admin overview', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('lists what needs the admin and the last 24 hours', async () => {
    stubApi({
      '/api/admin/overview': () => Response.json(busyDay),
    })
    renderAt('/admin')

    expect(await screen.findByText('Accounts to approve: 1')).toBeInTheDocument()
    expect(screen.getByText('The oldest signed up 2 days ago')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/admin/accounts?status=pending')
    expect(screen.getByText('Wikivoyage: 12 failures in 24 h')).toBeInTheDocument()
    expect(screen.getByText('last 1 hour ago · Timed out')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See' })).toHaveAttribute('href', '/admin/api/wikivoyage')
    expect(screen.getByText('Items: 2')).toBeInTheDocument()
    // 30 of 52 requests answered from cache.
    expect(screen.getByText('from cache, no call').nextSibling).toHaveTextContent('58 %')
  })

  it('says when there is nothing to do', async () => {
    stubApi({
      '/api/admin/overview': () => Response.json(quietDay),
    })
    renderAt('/admin')

    expect(await screen.findByText('Nothing to do')).toBeInTheDocument()
    expect(screen.getByText('from cache, no call').nextSibling).toHaveTextContent('0 %')
  })

  it('opens the ledger on the accounts to approve', async () => {
    stubApi({ '/api/admin/users?status=pending': () => Response.json({ accounts: [lea], counts }) })
    renderAt('/admin/accounts?status=pending')

    expect(await screen.findByRole('tab', { name: 'To approve 1' })).toHaveAttribute('aria-selected', 'true')
  })
})
