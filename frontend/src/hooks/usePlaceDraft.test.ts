import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Place } from '../models/place.ts'
import { usePlaceDraft } from './usePlaceDraft.ts'

const PARIS = { longitude: 2.34, latitude: 48.86 }
const LOUVRE = { longitude: 2.3376, latitude: 48.8606 }

function renderDraft(country = 'FR') {
  const onAdded = vi.fn<(place: Place) => void>()
  const hook = renderHook(({ code }) => usePlaceDraft(code, onAdded), { initialProps: { code: country } })
  return { ...hook, onAdded }
}

// Offers a place at PARIS, then goes through to its form.
function openForm(result: ReturnType<typeof renderDraft>['result']) {
  act(() => result.current.ask(PARIS, { x: 100, y: 200 }))
  act(() => result.current.start())
  act(() => result.current.move(LOUVRE))
  act(() => result.current.goTo('form'))
}

describe('usePlaceDraft', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('goes from the offer to the position, then to the form, keeping the pin where it was dropped', () => {
    const { result } = renderDraft()

    act(() => result.current.ask(PARIS, { x: 100, y: 200 }))
    expect(result.current.draft).toEqual({ step: 'asking', position: PARIS, point: { x: 100, y: 200 } })

    openForm(result)
    act(() => result.current.edit({ name: 'Louvre' }))
    act(() => result.current.goTo('position'))

    expect(result.current.draft).toEqual({
      step: 'position',
      position: LOUVRE,
      fields: { name: 'Louvre', category: null, mustDo: false },
    })
  })

  it('saves a complete place and tells it was added', async () => {
    const saved = { id: 'p1', name: 'Louvre' } as Place
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(saved, { status: 201 }))),
    )
    const { result, onAdded } = renderDraft()
    openForm(result)
    act(() => result.current.edit({ name: '  Louvre ', category: 'visit', mustDo: true }))

    act(() => result.current.save())

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(saved))
    expect(result.current.draft).toBeNull()
    expect(result.current.added).toBe('Louvre')
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual({
      country: 'FR',
      name: 'Louvre',
      category: 'visit',
      mustDo: true,
      ...LOUVRE,
    })
  })

  it('saves nothing while the form lacks its name or its category', () => {
    vi.stubGlobal('fetch', vi.fn())
    const { result } = renderDraft()
    openForm(result)
    act(() => result.current.edit({ name: 'Louvre' }))

    act(() => result.current.save())

    expect(fetch).not.toHaveBeenCalled()
  })

  it('keeps the form and says why when the place is not saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
    )
    const { result, onAdded } = renderDraft()
    openForm(result)
    act(() => result.current.edit({ name: 'Louvre', category: 'visit' }))

    act(() => result.current.save())

    await waitFor(() => expect(result.current.error).toBe('failed'))
    expect(result.current.draft?.step).toBe('form')
    expect(onAdded).not.toHaveBeenCalled()
  })

  it('drops the place on its way when another country opens', () => {
    const { result, rerender } = renderDraft()
    openForm(result)

    rerender({ code: 'ES' })

    expect(result.current.draft).toBeNull()
  })
})

describe('usePlaceDraft, waiting for a point', () => {
  it('puts the pin where the map is clicked, with an empty form', () => {
    const { result } = renderDraft()

    act(() => result.current.pick())
    expect(result.current.draft).toEqual({ step: 'picking' })
    act(() => result.current.placeAt(LOUVRE))

    expect(result.current.draft).toEqual({
      step: 'position',
      position: LOUVRE,
      fields: { name: '', category: null, mustDo: false },
    })
  })
})
