import { afterEach, describe, expect, it, vi } from 'vitest'

import { createPlace, deletePlace, fetchPlaces, updatePlace } from './places.ts'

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

describe('updatePlace and deletePlace', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sends only the fields to change, and gives the place back as saved', async () => {
    const saved = { id: 'p1', name: 'Louvre', visited: true }
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(saved))),
    )

    await expect(updatePlace('p1', { visited: true })).resolves.toEqual({ ok: true, place: saved })
    expect(fetch).toHaveBeenCalledWith('/api/places/p1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: '{"visited":true}',
    })
  })

  it('deletes a place', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))),
    )

    await expect(deletePlace('p1')).resolves.toEqual({ ok: true })
    expect(fetch).toHaveBeenCalledWith('/api/places/p1', { method: 'DELETE' })
  })

  it.each<[string, () => Promise<Response>, 'gone' | 'failed']>([
    ['no longer there', () => Promise.resolve(new Response(null, { status: 404 })), 'gone'],
    ['failing on the server', () => Promise.resolve(new Response(null, { status: 500 })), 'failed'],
    ['unreachable', () => Promise.reject(new TypeError('Failed to fetch')), 'failed'],
  ])('says why a place %s is not changed', async (_, answer, error) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(answer))

    await expect(updatePlace('p1', { mustDo: true })).resolves.toEqual({ ok: false, error })
    await expect(deletePlace('p1')).resolves.toEqual({ ok: false, error })
  })
})
