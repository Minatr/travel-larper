import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useScrolledDown } from './useScrolledDown.ts'

// jsdom lays nothing out: the sizes are set by hand.
function scrollable(scrollHeight: number, clientHeight: number): HTMLElement {
  const element = document.createElement('div')
  Object.defineProperty(element, 'scrollHeight', { value: scrollHeight })
  Object.defineProperty(element, 'clientHeight', { value: clientHeight })
  return element
}

function foldable(height: number): { current: HTMLElement } {
  const element = document.createElement('div')
  Object.defineProperty(element, 'offsetHeight', { value: height })
  return { current: element }
}

function scrollTo(element: HTMLElement, top: number) {
  act(() => {
    element.scrollTop = top
    element.dispatchEvent(new Event('scroll'))
  })
}

describe('useScrolledDown', () => {
  it('folds past a nudge, and unfolds only back near the top', () => {
    const element = scrollable(1000, 400)
    const { result } = renderHook(() => useScrolledDown({ current: element }, foldable(150), true))

    scrollTo(element, 20)
    expect(result.current).toBe(false)
    scrollTo(element, 60)
    expect(result.current).toBe(true)
    // Between the two thresholds: no flicker.
    scrollTo(element, 20)
    expect(result.current).toBe(true)
    scrollTo(element, 0)
    expect(result.current).toBe(false)
  })

  it('does not fold when folding would leave nothing to scroll', () => {
    // 100 px more than fits, the folding part hiding 150: once folded, all of it would fit.
    const element = scrollable(500, 400)
    const { result } = renderHook(() => useScrolledDown({ current: element }, foldable(150), true))

    scrollTo(element, 60)
    expect(result.current).toBe(false)
  })

  it('stays unfolded when inactive', () => {
    const element = scrollable(1000, 400)
    const { result } = renderHook(() => useScrolledDown({ current: element }, foldable(150), false))

    scrollTo(element, 200)
    expect(result.current).toBe(false)
  })
})
