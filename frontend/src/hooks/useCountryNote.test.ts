import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useCountryNote } from './useCountryNote.ts'

type Put = (init: RequestInit) => Promise<Response>

// The note API: GET answers an empty note, PUT answers `put`.
function stubNoteApi(put: Put) {
  const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
    init?.method === 'PUT' ? put(init) : Promise.resolve(Response.json({ note: '' })),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function puts(fetchMock: ReturnType<typeof stubNoteApi>): RequestInit[] {
  return fetchMock.mock.calls.flatMap(([, init]) => (init?.method === 'PUT' ? [init] : []))
}

const savedAs = (init: RequestInit) => Response.json(JSON.parse(init.body as string))

async function renderLoaded() {
  const hook = renderHook(() => useCountryNote('FR'))
  await act(() => vi.advanceTimersByTimeAsync(0))
  return hook
}

describe('useCountryNote', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    // Unmounted while fetch is still stubbed: leaving sends the note left, which must reach the stub, not the network.
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('saves one request at a time, then the text typed meanwhile', async () => {
    let finishFirst: (response: Response) => void = () => {}
    const fetchMock = stubNoteApi((init) =>
      puts(fetchMock).length === 1 ? new Promise((resolve) => (finishFirst = resolve)) : Promise.resolve(savedAs(init)),
    )
    const { result } = await renderLoaded()

    act(() => result.current.change('Navigo'))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    act(() => result.current.change('Navigo : 30 €'))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    // The first save is still under way: no second request beside it.
    expect(puts(fetchMock)).toHaveLength(1)

    await act(async () => finishFirst(Response.json({ note: 'Navigo' })))
    await act(() => vi.advanceTimersByTimeAsync(1000))

    expect(puts(fetchMock).map((init) => init.body)).toEqual([
      JSON.stringify({ note: 'Navigo' }),
      JSON.stringify({ note: 'Navigo : 30 €' }),
    ])
    expect(result.current.state).toMatchObject({ kind: 'ready', status: 'saved' })
  })

  it('does not try again a save the server refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = stubNoteApi(() =>
      Promise.resolve(Response.json({ code: 'account_suspended', message: '' }, { status: 403 })),
    )
    const { result, unmount } = await renderLoaded()

    act(() => result.current.change('TGV'))
    await act(() => vi.advanceTimersByTimeAsync(20_000))

    expect(puts(fetchMock)).toHaveLength(1)
    expect(result.current.state).toMatchObject({ kind: 'ready', text: 'TGV', status: 'rejected' })
    // Leaving tries once more, refused again: while its error is still silenced.
    unmount()
    await act(() => vi.advanceTimersByTimeAsync(0))
  })

  it('tries again a failed save, but no more once the note has left the screen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = stubNoteApi(() =>
      Promise.resolve(Response.json({ code: 'internal_error', message: '' }, { status: 500 })),
    )
    const { result, unmount } = await renderLoaded()

    act(() => result.current.change('TGV'))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(result.current.state).toMatchObject({ status: 'failed' })
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(puts(fetchMock)).toHaveLength(2)

    // Leaving sends the text once more, then nothing is tried again.
    unmount()
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    expect(puts(fetchMock)).toHaveLength(3)
  })

  it('sends the text left, with keepalive, when the tab is hidden', async () => {
    const fetchMock = stubNoteApi((init) => Promise.resolve(savedAs(init)))
    const { result } = await renderLoaded()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    act(() => result.current.change('Navigo'))
    document.dispatchEvent(new Event('visibilitychange'))

    expect(puts(fetchMock)).toEqual([
      expect.objectContaining({ body: JSON.stringify({ note: 'Navigo' }), keepalive: true }),
    ])
  })

  it('sends the text left when the page is closed', async () => {
    const fetchMock = stubNoteApi((init) => Promise.resolve(savedAs(init)))
    const { result } = await renderLoaded()

    act(() => result.current.change('Navigo'))
    window.dispatchEvent(new Event('pagehide'))

    expect(puts(fetchMock)).toEqual([expect.objectContaining({ keepalive: true })])
  })
})
