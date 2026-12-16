import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchPlaceAddress, readMapsLink, searchPlaces } from './placeFinder.ts'

const PARIS = { longitude: 2.35, latitude: 48.86 }

function answer(response: Response | Error) {
  const fetchMock = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('searchPlaces', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('asks for the places near a point, in a language', async () => {
    const fetchMock = answer(Response.json([{ name: 'Louvre', country: 'FR', longitude: 2.33, latitude: 48.86 }]))

    const result = await searchPlaces('louvre', PARIS, 'fr', new AbortController().signal)

    expect(fetchMock.mock.calls[0]).toEqual([
      '/api/places/search?q=louvre&lat=48.86&lon=2.35&lang=fr',
      expect.objectContaining({}),
    ])
    expect(result).toEqual({ ok: true, value: [{ name: 'Louvre', country: 'FR', longitude: 2.33, latitude: 48.86 }] })
  })

  it.each([
    [Response.json({ code: 'daily_limit', message: '' }, { status: 429 }), 'dailyLimit'],
    [Response.json({ code: 'search_unavailable', message: '' }, { status: 503 }), 'unavailable'],
    [Response.json({ code: 'rate_limited', message: '' }, { status: 429 }), 'unavailable'],
  ])('says why it did not answer', async (response, error) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    answer(response)

    expect(await searchPlaces('louvre', PARIS, 'en', new AbortController().signal)).toEqual({ ok: false, error })
  })

  it('says the search is unavailable when the API is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    answer(new TypeError('Failed to fetch'))

    expect(await searchPlaces('louvre', PARIS, 'en', new AbortController().signal)).toEqual({
      ok: false,
      error: 'unavailable',
    })
  })

  it('lets a cancelled search fail: a newer one replaced it', async () => {
    answer(new DOMException('Aborted', 'AbortError'))
    const controller = new AbortController()
    controller.abort()

    await expect(searchPlaces('louvre', PARIS, 'en', controller.signal)).rejects.toThrow('Aborted')
  })
})

describe('fetchPlaceAddress', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('gives the address and its town, or null at sea', async () => {
    answer(Response.json({ label: 'Rue Mercière, Lyon', city: 'Lyon' }))
    expect(await fetchPlaceAddress(PARIS, 'fr', new AbortController().signal)).toEqual({
      ok: true,
      value: { label: 'Rue Mercière, Lyon', city: 'Lyon' },
    })

    answer(Response.json({}))
    expect(await fetchPlaceAddress(PARIS, 'fr', new AbortController().signal)).toEqual({ ok: true, value: null })
  })
})

describe('readMapsLink', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('asks for the place of the link pasted', async () => {
    const fetchMock = answer(Response.json({ name: 'Louvre', latitude: 48.86, longitude: 2.33 }))

    const result = await readMapsLink('https://maps.app.goo.gl/AbC', 'fr', new AbortController().signal)

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/places/google-link?url=https%3A%2F%2Fmaps.app.goo.gl%2FAbC&lang=fr',
      expect.objectContaining({}),
    )
    expect(result).toEqual({ ok: true, value: { name: 'Louvre', latitude: 48.86, longitude: 2.33 } })
  })

  it.each([
    [Response.json({ code: 'not_a_place', message: '' }, { status: 422 }), 'notAPlace'],
    [Response.json({ code: 'daily_limit', message: '' }, { status: 429 }), 'dailyLimit'],
    [Response.json({ code: 'search_unavailable', message: '' }, { status: 503 }), 'unavailable'],
  ])('says why it gave no place', async (response, error) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    answer(response)

    expect(await readMapsLink('https://maps.app.goo.gl/AbC', 'en', new AbortController().signal)).toEqual({
      ok: false,
      error,
    })
  })
})
