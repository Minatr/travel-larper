import { render, screen, within } from '@testing-library/react'
import type { MultiPolygon, Polygon } from 'geojson'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { countryMapFile } from './lib/countryMap.ts'
import { countryMapData } from './lib/countryMapData.ts'
import { preloadPages, routes } from './routes.ts'
import { ME_URL, stubFetch, visitorResponse } from './test/fetch.ts'

// The globe and the admin panel, loaded on demand in the app: loaded first, for the pages to show at once.
beforeAll(preloadPages)

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

// Serves one square country with the given code (or several, on the same square): in the countries file, and as its
// own detailed shape (with more parts if given), turned into its map file. The visitor asks who they are on every page.
function stubCountries(code: string, otherParts: number[][][][] = [], others: string[] = []) {
  const square: Polygon = {
    type: 'Polygon',
    coordinates: [
      [
        [0, 45],
        [5, 45],
        [5, 50],
        [0, 50],
        [0, 45],
      ],
    ],
  }
  const countries = {
    type: 'FeatureCollection',
    features: [code, ...others].map((each) => ({
      type: 'Feature',
      properties: { code: each, colorGroup: 1 },
      geometry: square,
    })),
  }
  // The country's map file, as `make geo` prepares it.
  const detailed: MultiPolygon = { type: 'MultiPolygon', coordinates: [square.coordinates, ...otherParts] }
  const computed = countryMapData(code, square, detailed, null)
  if (computed === null) {
    throw new Error(`${code}: no map in the test`)
  }
  const mapFile = countryMapFile(computed)
  // A new Response per call: the globe and the country page both fetch the countries file, and a body can be read only
  // once.
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url === ME_URL
          ? visitorResponse()
          : [code, ...others].some((each) => url === `/api/countries/${each}?lang=en`)
            ? Response.json({
                code: url.slice('/api/countries/'.length, url.indexOf('?')),
                currencies: ['EUR'],
                languages: [{ code: 'fr', name: 'French' }],
                summary: { status: 'available', text: 'A country of Western Europe.', url: 'https://w/France' },
              })
            : [code, ...others].some((each) => url === `/geo/maps/${each}.json`)
              ? Response.json(mapFile)
              : url === '/geo/countries.json'
                ? new Response(JSON.stringify(countries))
                : new Response(null, { status: 404 }),
      ),
    ),
  )
}

describe('routes', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows the not found page for an unknown URL', () => {
    stubFetch(new Response(null, { status: 404 }))
    renderAt('/does-not-exist')

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/')
  })

  it('shows the globe on the home page', () => {
    // The globe loads the country shapes: no server in the tests.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    renderAt('/')

    expect(screen.getByRole('region', { name: 'World globe' })).toBeInTheDocument()
  })

  it('shows the map of a country on /countries/:code', async () => {
    stubCountries('FR')

    renderAt('/countries/FR')

    const map = await screen.findByRole('region', { name: 'Map of France' })
    expect(screen.getByRole('heading', { name: 'France' })).toBeInTheDocument()
    // Opened from its URL: no globe yet, and the dark ground at once while the map loads, out of sight.
    expect(screen.queryByRole('region', { name: 'World globe' })).not.toBeInTheDocument()
    const content = map.closest('[inert]')
    expect(content).toHaveStyle({ opacity: '0' })
    expect(content?.previousElementSibling).toHaveStyle({ opacity: '1' })
    expect(screen.getByRole('link', { name: 'Back to the globe' })).toHaveAttribute('href', '/')
    // The header's account button stays on a computer; on a phone, the search bar takes the whole row.
    const account = screen.getByRole('navigation')
    expect(within(account).getByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(account).toHaveClass('max-sm:invisible')
  })

  it('opens another country on the same map, which stays meanwhile', async () => {
    stubCountries('FR', [], ['CH'])
    const router = renderAt('/countries/FR')
    const france = await screen.findByRole('region', { name: 'Map of France' })

    await router.navigate('/countries/CH')

    // The same map, not built again: it glides to the country once its files are in.
    expect(await screen.findByRole('heading', { name: 'Switzerland' })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Map of Switzerland' })).toBe(france)
  })

  it("shows the country's facts and Wikivoyage summary in its panel", async () => {
    stubCountries('FR')

    renderAt('/countries/FR')

    const panel = await screen.findByRole('region', { name: 'France' })
    expect(await within(panel).findByText('A country of Western Europe.')).toBeInTheDocument()
    expect(within(panel).getAllByText('Euro · €').length).toBeGreaterThan(0)
    expect(within(panel).getAllByText('French').length).toBeGreaterThan(0)
    expect(within(panel).getByRole('link', { name: 'Wikivoyage' })).toHaveAttribute('href', 'https://w/France')
  })

  it('opens on a distant territory with ?territory=, and leads back to the mainland', async () => {
    const reunion = [
      [
        [55.3, -21.3],
        [55.8, -21.3],
        [55.8, -20.9],
        [55.3, -20.9],
        [55.3, -21.3],
      ],
    ]
    stubCountries('FR', [reunion])

    renderAt('/countries/FR?territory=reunion')

    expect(await screen.findByRole('heading', { name: 'France · Réunion' })).toBeInTheDocument()
    const insets = screen.getByRole('navigation', { name: 'Distant territory' })
    // Its own thumbnail gives way to the mainland's.
    expect(within(insets).queryByRole('link', { name: 'Réunion' })).not.toBeInTheDocument()
    expect(within(insets).getByRole('link', { name: /^France/ })).toHaveAttribute('href', '/countries/FR')
  })

  it('ignores an unknown territory', async () => {
    stubCountries('FR')

    renderAt('/countries/FR?territory=nowhere')

    expect(await screen.findByRole('heading', { name: 'France' })).toBeInTheDocument()
  })

  it('shows the not found page for an unknown country code, without warning about its missing borders', async () => {
    stubCountries('FR')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    renderAt('/countries/XX')

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(warn).not.toHaveBeenCalled()
  })

  it('shows the not found page for a malformed country code', async () => {
    stubCountries('FR')

    renderAt('/countries/..%2Ffr')

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/geo/countries/..'), expect.anything())
  })

  it('shows the health page, translated, on /status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    renderAt('/status')

    expect(screen.getByRole('heading', { name: 'Service status' })).toBeInTheDocument()
    expect(await screen.findByText('The API is unreachable.')).toBeInTheDocument()
  })

  it('opens the login page over the globe', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    renderAt('/login')

    expect(screen.getByRole('region', { name: 'World globe' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('shows no language switch: a visitor gets the browser language', () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    renderAt('/does-not-exist')

    expect(screen.queryByRole('button', { name: 'Français' })).not.toBeInTheDocument()
  })
})
