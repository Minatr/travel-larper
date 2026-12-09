import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchPlaces } from './places.ts'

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
