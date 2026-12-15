import { type RefObject, useEffect, useRef, useState } from 'react'

/** How far a finger must move before the gesture is known to go sideways or up and down, in pixels. */
const AXIS_LOCK_PX = 8
/** How far a finger must slide sideways to turn, in pixels. */
const SWIPE_PX = 60
/** A flick: shorter, but fast enough (pixels a millisecond) to turn all the same. */
const FLICK_SPEED = 0.4
const FLICK_MIN_PX = 20
/** Past the first or the last, the content follows the finger only this much: there is nothing that way. */
const EDGE_RESISTANCE = 0.3

/**
 * Lets a finger swipe sideways across the element of `ref`, as through an iPhone app's tabs: the content follows the
 * finger (`offset`, in pixels), then `onSwipe` is called with 1 for a swipe to the left (the next) or -1 to the right,
 * when it went far or fast enough and `canSwipe` allows that way; otherwise the content springs back. A gesture that
 * starts up or down is left to scrolling (and to the drawer's pull). `dragging` tells whether to drop the transition.
 */
export function useHorizontalSwipe(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  canSwipe: (step: 1 | -1) => boolean,
  onSwipe: (step: 1 | -1) => void,
) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const latest = useRef({ canSwipe, onSwipe })
  useEffect(() => {
    latest.current = { canSwipe, onSwipe }
  })

  useEffect(() => {
    const element = ref.current
    if (element === null || !enabled) {
      return
    }
    let start: { x: number; y: number; time: number } | null = null
    let axis: 'x' | 'y' | null = null
    let distance = 0

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp } : null
      axis = null
      distance = 0
    }
    const onMove = (event: TouchEvent) => {
      if (start === null) {
        return
      }
      const dx = event.touches[0].clientX - start.x
      const dy = event.touches[0].clientY - start.y
      if (axis === null && Math.hypot(dx, dy) >= AXIS_LOCK_PX) {
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
        setDragging(axis === 'x')
      }
      if (axis !== 'x') {
        return
      }
      // Sideways: the page must not scroll meanwhile.
      event.preventDefault()
      distance = dx
      const step = dx < 0 ? 1 : -1
      setOffset(latest.current.canSwipe(step) ? dx : dx * EDGE_RESISTANCE)
    }
    const onEnd = (event: TouchEvent) => {
      if (start !== null && axis === 'x') {
        const step = distance < 0 ? 1 : -1
        const speed = Math.abs(distance) / Math.max(event.timeStamp - start.time, 1)
        const far = Math.abs(distance) >= SWIPE_PX || (Math.abs(distance) >= FLICK_MIN_PX && speed >= FLICK_SPEED)
        if (far && latest.current.canSwipe(step)) {
          latest.current.onSwipe(step)
        }
      }
      start = null
      axis = null
      setDragging(false)
      setOffset(0)
    }

    element.addEventListener('touchstart', onStart, { passive: true })
    element.addEventListener('touchmove', onMove, { passive: false })
    element.addEventListener('touchend', onEnd)
    element.addEventListener('touchcancel', onEnd)
    return () => {
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchmove', onMove)
      element.removeEventListener('touchend', onEnd)
      element.removeEventListener('touchcancel', onEnd)
    }
  }, [ref, enabled])

  return { offset, dragging }
}
