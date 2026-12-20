import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EMPTY_FIELDS } from '../lib/placeDraft.ts'
import type { Place } from '../models/place.ts'
import { usePlaceDraft } from './usePlaceDraft.ts'

const PARIS = { longitude: 2.34, latitude: 48.86 }
const LOUVRE = { longitude: 2.3376, latitude: 48.8606 }

function renderDraft(country = 'FR') {
  const outcomes = {
    onAdded: vi.fn<(place: Place) => void>(),
    onEdited: vi.fn<(place: Place) => void>(),
    onGone: vi.fn<(id: string) => void>(),
  }
  const hook = renderHook(({ code }) => usePlaceDraft(code, outcomes), { initialProps: { code: country } })
  return { ...hook, ...outcomes }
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
      fields: { ...EMPTY_FIELDS, name: 'Louvre', category: null, mustDo: false },
    })
  })

  it('saves a complete place and passes it on', async () => {
    const saved = { id: 'p1', name: 'Louvre' } as Place
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(saved, { status: 201 }))),
    )
    const { result, onAdded } = renderDraft()
    openForm(result)
    act(() => result.current.edit({ name: '  Louvre ', category: 'visit', mustDo: true }))

    act(() => result.current.save({ label: 'Rue de Rivoli, Paris', city: 'Paris' }))

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(saved))
    expect(result.current.draft).toBeNull()
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual({
      country: 'FR',
      name: 'Louvre',
      category: 'visit',
      mustDo: true,
      ...LOUVRE,
      address: 'Rue de Rivoli, Paris',
      city: 'Paris',
    })
  })

  it("saves a place's details, and the OpenStreetMap object it was found as", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ id: 'p1' }, { status: 201 }))),
    )
    const { result, onAdded } = renderDraft()
    act(() => result.current.startFound(LOUVRE, 'Musée du Louvre', 'visit', 'way/24237451'))
    act(() => result.current.goTo('form'))
    act(() =>
      result.current.edit({
        price: '22',
        currency: 'EUR',
        paymentMethods: ['card'],
        website: 'louvre.fr',
        phone: ' +33 1 40 20 53 17 ',
        notes: ' Book ahead ',
      }),
    )

    act(() => result.current.save(null))

    await waitFor(() => expect(onAdded).toHaveBeenCalled())
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toMatchObject({
      priceCents: 2200,
      priceCurrency: 'EUR',
      paymentMethods: ['card'],
      website: 'https://louvre.fr',
      phone: '+33 1 40 20 53 17',
      notes: 'Book ahead',
      osmRef: 'way/24237451',
    })
  })

  it('saves nothing while the form lacks its name or its category', () => {
    vi.stubGlobal('fetch', vi.fn())
    const { result } = renderDraft()
    openForm(result)
    act(() => result.current.edit({ name: 'Louvre' }))

    act(() => result.current.save(null))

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

    act(() => result.current.save(null))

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

  it('takes the place on its way to the country opened for it', () => {
    const { result, rerender } = renderDraft()
    openForm(result)
    act(() => result.current.edit({ name: 'Jet d’eau' }))
    act(() => result.current.goTo('position'))

    act(() => result.current.follow('CH'))
    rerender({ code: 'CH' })

    expect(result.current.draft).toEqual({
      step: 'position',
      position: LOUVRE,
      fields: { ...EMPTY_FIELDS, name: 'Jet d’eau', category: null, mustDo: false },
    })
  })

  it("puts the pin of a place offered on a neighbor's land in the country opened for it", () => {
    const { result, rerender } = renderDraft()
    act(() => result.current.ask(PARIS, { x: 100, y: 200 }))

    act(() => result.current.follow('CH'))
    rerender({ code: 'CH' })

    expect(result.current.draft).toEqual({
      step: 'position',
      position: PARIS,
      fields: { ...EMPTY_FIELDS, name: '', category: null, mustDo: false },
    })
  })

  it('drops an empty form at once', () => {
    const { result } = renderDraft()
    openForm(result)

    act(() => result.current.cancel())

    expect(result.current.draft).toBeNull()
  })

  it('asks before dropping what is typed, on the form, even from the position', () => {
    const { result } = renderDraft()
    openForm(result)
    act(() => result.current.edit({ name: 'Louvre' }))
    act(() => result.current.goTo('position'))

    act(() => result.current.cancel())
    expect(result.current.discarding).toBe(true)
    expect(result.current.draft?.step).toBe('form')

    // Escape, asked: the question closes, the place stays.
    act(() => result.current.cancel())
    expect(result.current.discarding).toBe(false)

    act(() => result.current.cancel())
    act(() => result.current.keepEditing())
    expect(result.current.discarding).toBe(false)
    expect(result.current.draft).not.toBeNull()

    act(() => result.current.cancel())
    act(() => result.current.discard())
    expect(result.current.draft).toBeNull()
    expect(result.current.discarding).toBe(false)
  })
})

describe('usePlaceDraft, a place found by the search', () => {
  it('puts its pin at its position, named and its category guessed', () => {
    const { result } = renderDraft()

    act(() => result.current.startFound(LOUVRE, 'Musée du Louvre', 'visit'))

    const fields = { ...EMPTY_FIELDS, name: 'Musée du Louvre', category: 'visit', mustDo: false }
    expect(result.current.draft).toEqual({ step: 'position', position: LOUVRE, fields, found: fields })
    // Nothing typed yet: dropped at once.
    act(() => result.current.cancel())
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
      fields: { ...EMPTY_FIELDS, name: '', category: null, mustDo: false },
    })
  })
})

describe('usePlaceDraft, changing a place', () => {
  const LOUVRE_PLACE: Place = {
    id: 'p1',
    country: 'FR',
    name: 'Louvre',
    category: 'visit',
    mustDo: false,
    visited: false,
    paymentMethods: [],
    ...LOUVRE,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('stays in its country: a place being changed does not follow another one', () => {
    const { result, rerender } = renderDraft()
    act(() => result.current.startEdit(LOUVRE_PLACE))

    act(() => result.current.follow('CH'))
    rerender({ code: 'CH' })

    expect(result.current.draft).toBeNull()
  })

  it('opens its form filled in, and goes from it to its position and back', () => {
    const { result } = renderDraft()

    act(() => result.current.startEdit(LOUVRE_PLACE))
    expect(result.current.draft).toEqual({
      step: 'form',
      position: LOUVRE,
      fields: { ...EMPTY_FIELDS, name: 'Louvre', category: 'visit', mustDo: false },
      editing: LOUVRE_PLACE,
    })
    act(() => result.current.goTo('position'))
    act(() => result.current.move(PARIS))
    act(() => result.current.goTo('form'))

    expect(result.current.draft).toMatchObject({ step: 'form', position: PARIS, editing: LOUVRE_PLACE })
  })

  describe('the hours', () => {
    const week = Array.from({ length: 7 }, () => [{ opens: '10:00', closes: '18:00' }])

    it('sets the hours typed after the other changes, on their own route', async () => {
      const saved = { ...LOUVRE_PLACE, mustDo: true, hours: { days: week }, hoursStatus: 'manual' as const }
      const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() =>
        Promise.resolve(Response.json(saved)),
      )
      vi.stubGlobal('fetch', fetchMock)
      const { result, onEdited } = renderDraft()
      act(() => result.current.startEdit(LOUVRE_PLACE))
      act(() => result.current.edit({ mustDo: true, hours: week }))

      act(() => result.current.save(null))

      await waitFor(() => expect(onEdited).toHaveBeenCalledWith(saved))
      expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
        ['/api/places/p1', 'PATCH'],
        ['/api/places/p1/hours', 'PUT'],
      ])
    })

    it('forgets hours set by hand to look them up again, and sends nothing for the same week', async () => {
      const manual = { ...LOUVRE_PLACE, hours: { days: week }, hoursStatus: 'manual' as const }
      const fetchMock = vi.fn(() => Promise.resolve(Response.json(LOUVRE_PLACE)))
      vi.stubGlobal('fetch', fetchMock)
      const { result, onEdited } = renderDraft()

      act(() => result.current.startEdit(manual))
      act(() => result.current.edit({ hours: week.map((ranges) => [...ranges]) }))
      act(() => result.current.save(null))
      expect(fetchMock).not.toHaveBeenCalled()

      act(() => result.current.startEdit(manual))
      act(() => result.current.edit({ hours: 'osm' }))
      act(() => result.current.save(null))

      await waitFor(() => expect(onEdited).toHaveBeenCalledWith(LOUVRE_PLACE))
      expect(fetchMock).toHaveBeenCalledWith('/api/places/p1/hours', { method: 'DELETE' })
    })

    it('sets the hours of a new place once it exists', async () => {
      const created = { ...LOUVRE_PLACE }
      const withHours = { ...created, hours: { days: week }, hoursStatus: 'manual' as const }
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(Response.json(created, { status: 201 }))
        .mockResolvedValueOnce(Response.json(withHours))
      vi.stubGlobal('fetch', fetchMock)
      const { result, onAdded } = renderDraft()
      openForm(result)
      act(() => result.current.edit({ name: 'Louvre', category: 'visit', hours: week }))

      act(() => result.current.save(null))

      await waitFor(() => expect(onAdded).toHaveBeenCalledWith(withHours))
      expect(fetchMock).toHaveBeenLastCalledWith('/api/places/p1/hours', expect.objectContaining({ method: 'PUT' }))
    })
  })

  it('saves only what changed', async () => {
    const saved = { ...LOUVRE_PLACE, mustDo: true }
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(saved))),
    )
    const { result, onEdited } = renderDraft()
    act(() => result.current.startEdit(LOUVRE_PLACE))
    act(() => result.current.edit({ mustDo: true }))

    act(() => result.current.save(null))

    await waitFor(() => expect(onEdited).toHaveBeenCalledWith(saved))
    expect(fetch).toHaveBeenCalledWith('/api/places/p1', expect.objectContaining({ body: '{"mustDo":true}' }))
    expect(result.current.draft).toBeNull()
  })

  it('just closes an untouched form', () => {
    vi.stubGlobal('fetch', vi.fn())
    const { result, onEdited } = renderDraft()
    act(() => result.current.startEdit(LOUVRE_PLACE))

    act(() => result.current.save(null))

    expect(fetch).not.toHaveBeenCalled()
    expect(onEdited).not.toHaveBeenCalled()
    expect(result.current.draft).toBeNull()
  })

  it('closes at once while nothing changed, and asks once something did', () => {
    const { result } = renderDraft()
    act(() => result.current.startEdit(LOUVRE_PLACE))
    act(() => result.current.cancel())
    expect(result.current.draft).toBeNull()

    act(() => result.current.startEdit(LOUVRE_PLACE))
    act(() => result.current.goTo('position'))
    act(() => result.current.move(PARIS))
    act(() => result.current.cancel())

    expect(result.current.discarding).toBe(true)
  })

  it('says when the place was deleted elsewhere meanwhile', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
    )
    const { result, onGone } = renderDraft()
    act(() => result.current.startEdit(LOUVRE_PLACE))
    act(() => result.current.edit({ name: 'Musée du Louvre' }))

    act(() => result.current.save(null))

    await waitFor(() => expect(onGone).toHaveBeenCalledWith('p1'))
    expect(result.current.draft).toBeNull()
  })

  it('keeps the form and says why when the changes are refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ code: 'invalid_place', message: '' }, { status: 400 }))),
    )
    const { result } = renderDraft()
    act(() => result.current.startEdit(LOUVRE_PLACE))
    act(() => result.current.edit({ name: 'Musée du Louvre' }))

    act(() => result.current.save(null))

    await waitFor(() => expect(result.current.error).toBe('invalid'))
    expect(result.current.draft?.step).toBe('form')
  })
})
