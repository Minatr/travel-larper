import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { NO_FILTERS } from '../lib/placeFilters.ts'
import { usePlaceFilters } from './usePlaceFilters.ts'

describe('usePlaceFilters', () => {
  it('toggles each filter and clears them all', () => {
    const { result } = renderHook(() => usePlaceFilters('FR'))

    act(() => result.current.toggleCategory('food'))
    act(() => result.current.toggleMustDo())
    act(() => result.current.toggleHideVisited())
    act(() => result.current.toggleVisibleOnly())
    expect(result.current.filters).toEqual({ categories: ['food'], mustDo: true, hideVisited: true, visibleOnly: true })

    act(() => result.current.clear())
    expect(result.current.filters).toEqual(NO_FILTERS)
  })

  it('starts another country without any filter', () => {
    const { result, rerender } = renderHook(({ country }) => usePlaceFilters(country), {
      initialProps: { country: 'FR' },
    })
    act(() => result.current.toggleMustDo())

    rerender({ country: 'IT' })

    expect(result.current.filters).toEqual(NO_FILTERS)
  })
})
