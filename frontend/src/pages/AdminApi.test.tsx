import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { ApiCallCounts, ApiServiceUsageDetail, ApiUsageList } from '../models/admin.ts'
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

const zero: ApiCallCounts = { ok: 0, cacheHit: 0, failed: 0, rateLimited: 0 }

function usageList(period: '24h' | '30d', totals: ApiCallCounts): ApiUsageList {
  return { period, services: [{ service: 'wikivoyage', totals, slices: [zero, totals] }] }
}

const detail: ApiServiceUsageDetail = {
  period: '24h',
  service: 'wikivoyage',
  totals: { ok: 30, cacheHit: 66, failed: 3, rateLimited: 1 },
  slices: [zero, { ok: 30, cacheHit: 66, failed: 3, rateLimited: 1 }],
  errorKinds: [
    { kind: 'timeout', calls: 2 },
    { kind: 'http', calls: 1 },
  ],
  lastError: { at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), kind: 'http', httpStatus: 503 },
  medianMs: 210,
  slowMs: 640,
  visitorRequests: 25,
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

describe('admin API section', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows a card per service, its requests by outcome, and leads to its detail', async () => {
    stubApi({
      '/api/admin/api-usage?period=24h': () => Response.json(usageList('24h', { ...zero, ok: 4, cacheHit: 40 })),
    })
    const router = renderAt('/admin/api')

    const card = await screen.findByRole('link', { name: 'Wikivoyage: see the detail' })
    expect(within(card).getByText('From cache, no call').nextSibling).toHaveTextContent('40')
    expect(within(card).getByText('OK')).toBeInTheDocument()
    expect(within(card).getByText('No quota · slowed down: 0')).toBeInTheDocument()
    expect(
      within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('link', { name: 'API' }),
    ).toHaveAttribute('aria-current', 'page')

    fireEvent.click(card)
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/api/wikivoyage'))
  })

  it('keeps the period in the address, and asks for it', async () => {
    const fetchMock = stubApi({
      '/api/admin/api-usage?period=24h': () => Response.json(usageList('24h', zero)),
      '/api/admin/api-usage?period=30d': () => Response.json(usageList('30d', { ...zero, failed: 2 })),
    })
    const router = renderAt('/admin/api')

    fireEvent.click(await screen.findByRole('tab', { name: '30 days' }))

    expect(await screen.findByText('Failures: 2')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?period=30d')
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/api-usage?period=30d', expect.anything())
    expect(screen.getByRole('link', { name: 'Wikivoyage: see the detail' })).toHaveAttribute(
      'href',
      '/admin/api/wikivoyage?period=30d',
    )
  })

  it('details a service: what became of its requests, its failures, its speed', async () => {
    stubApi({ '/api/admin/api-usage/wikivoyage?period=24h': () => Response.json(detail) })
    renderAt('/admin/api/wikivoyage')

    expect(await screen.findByRole('heading', { name: 'Wikivoyage' })).toBeInTheDocument()
    expect(screen.getByText('66 · 66 %')).toBeInTheDocument()
    expect(screen.getByText('last 3 hours ago · Service error (HTTP 503)')).toBeInTheDocument()
    expect(screen.getByText('Timed out').nextSibling).toHaveTextContent('2')
    expect(screen.getByText('210 ms')).toBeInTheDocument()
    expect(screen.getByText('25 %')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All services' })).toHaveAttribute('href', '/admin/api')
  })

  it('tells when a slice was and its requests when its bar is tapped', async () => {
    stubApi({ '/api/admin/api-usage/wikivoyage?period=24h': () => Response.json(detail) })
    renderAt('/admin/api/wikivoyage')
    await screen.findByRole('heading', { name: 'Wikivoyage' })

    const columns = document.querySelectorAll('rect.fill-transparent')
    expect(columns).toHaveLength(2)
    fireEvent.pointerDown(columns[1]!)

    // The card is drawn just after the chart.
    const card = columns[1]!.closest('svg')!.nextElementSibling as HTMLElement
    expect(card).toHaveTextContent('100 requests')
    expect(within(card).getByText('From cache, no call').nextSibling).toHaveTextContent('66')
    fireEvent.pointerDown(columns[1]!)
    expect(columns[1]!.closest('svg')!.nextElementSibling).toBeNull()
  })

  it('shows no response time without a real call, and says when nothing failed', async () => {
    const onlyCache = { ...detail, totals: { ...zero, cacheHit: 5 }, errorKinds: [], lastError: undefined }
    stubApi({
      '/api/admin/api-usage/wikivoyage?period=24h': () =>
        Response.json({ ...onlyCache, medianMs: undefined, slowMs: undefined }),
    })
    renderAt('/admin/api/wikivoyage')

    expect(await screen.findByText('No failure')).toBeInTheDocument()
    expect(screen.getAllByText('—')).toHaveLength(2)
    expect(screen.getAllByText('no real call over the period')).toHaveLength(2)
  })

  it('says when a service is not counted', async () => {
    stubApi({})
    renderAt('/admin/api/nominatim')

    expect(await screen.findByRole('alert')).toHaveTextContent('This service is not counted.')
  })
})
