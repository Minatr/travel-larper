import { afterEach, describe, expect, it, vi } from 'vitest'

// The download is kept for the whole app: each test loads the module anew.
async function freshFetchCountries() {
  vi.resetModules()
  const { fetchCountries } = await import('./countries.ts')
  return fetchCountries
}

const countries = { type: 'FeatureCollection', features: [] }

describe('fetchCountryMap', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('downloads the prepared map of a country', async () => {
    const file = { bounds: [0, 0, 1, 1], labelArea: { type: 'MultiPolygon', coordinates: [] }, insets: [] }
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(file))),
    )
    const { fetchCountryMap } = await import('./countries.ts')

    await expect(fetchCountryMap('FR')).resolves.toEqual(file)
    expect(fetch).toHaveBeenCalledWith('/geo/maps/FR.json', { signal: undefined })
  })

  it('gives null for a country without a map', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
    )
    const { fetchCountryMap } = await import('./countries.ts')

    await expect(fetchCountryMap('XX')).resolves.toBeNull()
  })

  it('fails on a failed download', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
    )
    const { fetchCountryMap } = await import('./countries.ts')

    await expect(fetchCountryMap('FR')).rejects.toThrow('HTTP 500')
  })
})

describe('countryMapPath', () => {
  it('names the files of a country map', async () => {
    const { countryMapPath } = await import('./countries.ts')

    expect(countryMapPath('FR')).toBe('/geo/maps/FR.json')
    expect(countryMapPath('FR', 'mask')).toBe('/geo/maps/FR.mask.json')
  })
})

describe('fetchCountries', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('downloads the countries once for every caller', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(countries))))
    vi.stubGlobal('fetch', fetchMock)
    const fetchCountries = await freshFetchCountries()

    const [first, second] = await Promise.all([fetchCountries(), fetchCountries()])

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(second).toBe(first)
  })

  it('tries again after a failed download', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(countries)))
    vi.stubGlobal('fetch', fetchMock)
    const fetchCountries = await freshFetchCountries()

    await expect(fetchCountries()).rejects.toThrow('HTTP 503')
    await expect(fetchCountries()).resolves.toEqual(countries)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
