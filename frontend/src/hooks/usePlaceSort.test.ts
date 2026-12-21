import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { usePlaceSort } from './usePlaceSort.ts'

const PARIS = { latitude: 48.8566, longitude: 2.3522 }

// The browser's geolocation, answering with `answer` (a position, or a refusal).
function stubGeolocation(answer: 'refused' | typeof PARIS) {
  const getCurrentPosition = vi.fn((success: PositionCallback, failure: PositionErrorCallback) => {
    if (answer === 'refused') {
      failure({ code: 1, message: 'denied' } as GeolocationPositionError)
    } else {
      success({ coords: answer } as GeolocationPosition)
    }
  })
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  return getCurrentPosition
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation')
  window.localStorage.clear()
})

describe('usePlaceSort', () => {
  it('remembers the order by name, for every country', () => {
    const { result, rerender } = renderHook(({ country }) => usePlaceSort(country), {
      initialProps: { country: 'FR' },
    })

    act(() => result.current.choose('name'))
    rerender({ country: 'IT' })

    expect(result.current.sort).toBe('name')
    expect(renderHook(() => usePlaceSort('ES')).result.current.sort).toBe('name')
  })

  it('sorts from the user position once given', () => {
    stubGeolocation(PARIS)
    const { result } = renderHook(() => usePlaceSort('FR'))

    act(() => result.current.choose('nearMe'))

    expect(result.current).toMatchObject({ sort: 'nearMe', origin: PARIS, status: 'idle' })
  })

  it('says the position is unavailable when refused, and offers a point instead', () => {
    stubGeolocation('refused')
    const { result } = renderHook(() => usePlaceSort('FR'))

    act(() => result.current.choose('nearMe'))
    expect(result.current).toMatchObject({ sort: 'nearMe', origin: null, status: 'unavailable' })

    act(() => result.current.pickPoint())
    expect(result.current.status).toBe('picking')
    act(() => result.current.placePoint(PARIS, false))
    expect(result.current).toMatchObject({ sort: 'nearPoint', origin: PARIS, status: 'idle' })
  })

  it('lets the point be adjusted before going back to the list, when asked', () => {
    const { result } = renderHook(() => usePlaceSort('FR'))
    const LYON = { latitude: 45.764, longitude: 4.8357 }

    act(() => result.current.choose('nearPoint'))
    act(() => result.current.placePoint(PARIS, true))
    expect(result.current).toMatchObject({ sort: 'nearPoint', origin: PARIS, status: 'adjusting' })
    act(() => result.current.movePoint(LYON))
    act(() => result.current.doneAdjusting())

    expect(result.current).toMatchObject({ sort: 'nearPoint', origin: LYON, status: 'idle' })
  })

  it('says the position is unavailable without geolocation', () => {
    const { result } = renderHook(() => usePlaceSort('FR'))

    act(() => result.current.choose('nearMe'))

    expect(result.current.status).toBe('unavailable')
  })

  it('waits for a point, keeping the order until one is picked or given up', () => {
    const { result } = renderHook(() => usePlaceSort('FR'))

    act(() => result.current.choose('nearPoint'))
    expect(result.current).toMatchObject({ sort: 'default', status: 'picking' })
    act(() => result.current.cancelPicking())

    expect(result.current).toMatchObject({ sort: 'default', origin: null, status: 'idle' })
  })

  it('sorts around a place, then back to the order remembered', () => {
    const { result } = renderHook(() => usePlaceSort('FR'))
    act(() => result.current.choose('name'))

    act(() => result.current.around('louvre'))
    expect(result.current).toMatchObject({ sort: 'nearPlace', placeId: 'louvre' })
    act(() => result.current.clear())

    expect(result.current).toMatchObject({ sort: 'name', placeId: null, origin: null })
  })

  it('forgets the point and the nearest order in another country, not remembered', () => {
    const { result, rerender } = renderHook(({ country }) => usePlaceSort(country), {
      initialProps: { country: 'FR' },
    })
    act(() => result.current.placePoint(PARIS, false))

    rerender({ country: 'IT' })

    expect(result.current).toMatchObject({ sort: 'default', origin: null, status: 'idle' })
  })
})
