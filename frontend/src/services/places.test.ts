import { afterEach, describe, expect, it, vi } from 'vitest'

import { createPlace, fetchPlaces } from './places.ts'

describe('fetchPlaces', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("asks for the country's places", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json([]))),
    )

    await expect(fetchPlaces('FR')).resolves.toEqual([])
    expect(fetch).toHaveBeenCalledWith('/api/places?country=FR', { signal: undefined })
  })

  it('fails when the backend refuses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ code: 'unauthorized', message: '' }, { status: 401 }))),
    )

    await expect(fetchPlaces('FR')).rejects.toThrow('HTTP 401')
  })
})

describe('createPlace', () => {
  const input = {
    country: 'FR',
    name: 'Louvre',
    category: 'visit' as const,
    mustDo: true,
    latitude: 48.86,
    longitude: 2.34,
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sends the place and gives it back as saved', async () => {
    const saved = { ...input, id: 'p1', visited: false, createdAt: '', updatedAt: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(saved, { status: 201 }))),
    )

    await expect(createPlace(input)).resolves.toEqual({ ok: true, place: saved })
    expect(fetch).toHaveBeenCalledWith('/api/places', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  })

  it.each<[string, () => Promise<Response>, 'invalid' | 'failed']>([
    [
      'refused as invalid',
      () => Promise.resolve(Response.json({ code: 'invalid_place', message: '' }, { status: 400 })),
      'invalid',
    ],
    ['failing on the server', () => Promise.resolve(new Response(null, { status: 500 })), 'failed'],
    ['unreachable', () => Promise.reject(new TypeError('Failed to fetch')), 'failed'],
  ])('says why a place %s is not saved', async (_, answer, error) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(answer))

    await expect(createPlace(input)).resolves.toEqual({ ok: false, error })
  })
})
