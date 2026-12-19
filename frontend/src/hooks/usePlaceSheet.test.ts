import { act, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Place } from '../models/place.ts'
import type { PlacesControls } from './usePlaces.ts'
import { usePlaceSheet } from './usePlaceSheet.ts'

const LOUVRE: Place = {
  id: 'p1',
  country: 'FR',
  name: 'Louvre',
  category: 'visit',
  latitude: 48.86,
  longitude: 2.34,
  mustDo: false,
  visited: false,
  paymentMethods: [],
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
}

// The places as usePlaces keeps them, in a hook state of their own: the sheet reads the selected place from them.
function renderSheet() {
  const onRemoved = vi.fn<(place: Place) => void>()
  const onGone = vi.fn()
  const hook = renderHook(
    ({ code }) => {
      const [list, setList] = useState<Place[]>([LOUVRE])
      const places: PlacesControls = {
        state: { kind: 'ready', places: list },
        addPlace: (place) => setList((current) => [...current, place]),
        replacePlace: (place) => setList((current) => current.map((other) => (other.id === place.id ? place : other))),
        removePlace: (id) => setList((current) => current.filter((place) => place.id !== id)),
      }
      return { sheet: usePlaceSheet(code, places, onRemoved, onGone), list }
    },
    { initialProps: { code: 'FR' } },
  )
  return { ...hook, onRemoved, onGone }
}

describe('usePlaceSheet', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('opens and closes the sheet of a place, and closes it for another country', () => {
    const { result, rerender } = renderSheet()

    act(() => result.current.sheet.select('p1'))
    expect(result.current.sheet.selected).toEqual(LOUVRE)
    act(() => result.current.sheet.close())
    expect(result.current.sheet.selected).toBeNull()

    act(() => result.current.sheet.select('p1'))
    rerender({ code: 'ES' })
    expect(result.current.sheet.selected).toBeNull()
  })

  it('shows a tick at once, then keeps it once saved', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ ...LOUVRE, visited: true }))),
    )
    const { result } = renderSheet()
    act(() => result.current.sheet.select('p1'))

    act(() => result.current.sheet.toggle('visited'))

    expect(result.current.sheet.selected?.visited).toBe(true)
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    expect(result.current.sheet.selected?.visited).toBe(true)
    expect(result.current.sheet.error).toBeNull()
  })

  it('takes the tick back when it is not saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
    )
    const { result } = renderSheet()
    act(() => result.current.sheet.select('p1'))

    act(() => result.current.sheet.toggle('mustDo'))

    await waitFor(() => expect(result.current.sheet.error).toBe('save'))
    expect(result.current.sheet.selected?.mustDo).toBe(false)
  })

  it('deletes the place and closes its sheet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))),
    )
    const { result, onRemoved } = renderSheet()
    act(() => result.current.sheet.select('p1'))

    act(() => result.current.sheet.remove())

    await waitFor(() => expect(onRemoved).toHaveBeenCalledWith(LOUVRE))
    expect(result.current.list).toEqual([])
    expect(result.current.sheet.selected).toBeNull()
  })

  it('takes off a place deleted elsewhere', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
    )
    const { result, onGone } = renderSheet()
    act(() => result.current.sheet.select('p1'))

    act(() => result.current.sheet.toggle('visited'))

    await waitFor(() => expect(onGone).toHaveBeenCalledOnce())
    expect(result.current.list).toEqual([])
  })

  describe('the hours lookup', () => {
    it('shows the hours found, and says when OpenStreetMap knows none', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(Response.json({ ...LOUVRE, hoursStatus: 'missing' }))),
      )
      const { result } = renderSheet()
      act(() => result.current.sheet.select('p1'))

      act(() => result.current.sheet.lookUpHours(LOUVRE))

      expect(result.current.sheet.lookup).toBe('looking')
      await waitFor(() => expect(result.current.sheet.lookup).toBe('none'))
      expect(fetch).toHaveBeenCalledWith('/api/places/p1/hours/lookup', { method: 'POST' })
      expect(result.current.sheet.selected?.hoursStatus).toBe('missing')
    })

    it.each([
      [503, 'search_unavailable', 'failed'],
      [429, 'daily_limit', 'dailyLimit'],
    ])('says why it failed (HTTP %i, %s)', async (status, code, state) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(Response.json({ code, message: '' }, { status }))),
      )
      const { result } = renderSheet()
      act(() => result.current.sheet.select('p1'))

      act(() => result.current.sheet.lookUpHours(LOUVRE))

      await waitFor(() => expect(result.current.sheet.lookup).toBe(state))
    })
  })
})
