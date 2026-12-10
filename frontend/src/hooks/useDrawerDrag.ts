import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react'

/** Distance a finger must slide to pull the drawer up or fold it down, in pixels. */
const SWIPE_PX = 40
/** A flick: shorter, but fast enough (pixels a millisecond) to open or fold the drawer all the same, like iOS. */
const FLICK_SPEED = 0.5
const FLICK_MIN_PX = 12
/** How much further sideways than down a finger may go before its gesture counts as a swipe, not a pull, in pixels. */
const SIDEWAYS_SLACK_PX = 6
/** How far a folded drawer follows a finger pulling it up before it opens, in pixels: a hint, not a full drag. */
const FOLDED_PULL_PX = 60

/**
 * Lets a finger drag a bottom drawer: by its top (`handlers`), open or folded; and, open, from anywhere in its
 * scrolling content (the element of `scrollAreaRef`), as on iOS: a finger going down while the content is at its top
 * pulls the drawer instead of scrolling, even after scrolling back up in the same gesture; going up, the content
 * scrolls. Released past SWIPE_PX, or flicked, the drawer opens or folds; otherwise it springs back. `offset` is how
 * far to move the drawer now, `dragging` whether to drop its transition meanwhile. A click that ends a drag is not a
 * tap (`isTap`).
 */
export function useDrawerDrag(
  open: boolean,
  setOpen: (open: boolean) => void,
  scrollAreaRef: RefObject<HTMLElement | null>,
) {
  const startY = useRef<number | null>(null)
  const startTime = useRef(0)
  const dragged = useRef(false)
  const [offset, setOffset] = useState(0)

  function follow(distance: number) {
    // Open: only down. Folded: only up, braked.
    setOffset(open ? Math.max(0, distance) : Math.max(-FOLDED_PULL_PX, Math.min(0, distance / 2)))
  }
  function release(distance: number, milliseconds: number) {
    setOffset(0)
    const speed = Math.abs(distance) / Math.max(milliseconds, 1)
    if (Math.abs(distance) >= SWIPE_PX || (Math.abs(distance) >= FLICK_MIN_PX && speed >= FLICK_SPEED)) {
      dragged.current = true
      setOpen(distance < 0)
    }
  }

  const latest = useRef({ follow, release })
  useEffect(() => {
    latest.current = { follow, release }
  })
  usePullFromContent(scrollAreaRef, open, latest)

  return {
    offset,
    // Released, the offset goes back to 0, with the transition: the drawer springs to its place.
    dragging: offset !== 0,
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        // A finger only: on a computer, the panel stays put.
        if (event.pointerType !== 'touch') {
          return
        }
        startY.current = event.clientY
        startTime.current = event.timeStamp
        dragged.current = false
      },
      onPointerMove: (event: PointerEvent) => {
        if (startY.current !== null) {
          follow(event.clientY - startY.current)
        }
      },
      onPointerUp: (event: PointerEvent) => {
        if (startY.current === null) {
          return
        }
        const distance = event.clientY - startY.current
        startY.current = null
        release(distance, event.timeStamp - startTime.current)
      },
      onPointerCancel: () => {
        startY.current = null
        setOffset(0)
      },
    },
    isTap: () => {
      const tap = !dragged.current
      dragged.current = false
      return tap
    },
  }
}

type DragSteps = { follow: (distance: number) => void; release: (distance: number, milliseconds: number) => void }

// The pull from the content: native touch listeners, as only a non-passive touchmove can keep the browser from
// scrolling (or reloading the page) while the drawer follows the finger.
function usePullFromContent(area: RefObject<HTMLElement | null>, open: boolean, steps: RefObject<DragSteps>) {
  useEffect(() => {
    const element = area.current
    if (element === null || !open) {
      return
    }
    let lastY: number | null = null
    let startX = 0
    // Sideways, the gesture is a swipe through the tabs: never a pull.
    let sideways = false
    let pullFrom: { y: number; time: number } | null = null

    const onStart = (event: TouchEvent) => {
      lastY = event.touches.length === 1 ? event.touches[0].clientY : null
      startX = event.touches[0]?.clientX ?? 0
      sideways = false
      pullFrom = null
    }
    const onMove = (event: TouchEvent) => {
      if (lastY === null || sideways) {
        return
      }
      const y = event.touches[0].clientY
      if (pullFrom === null && Math.abs(event.touches[0].clientX - startX) > Math.abs(y - lastY) + SIDEWAYS_SLACK_PX) {
        sideways = true
        return
      }
      if (pullFrom === null && y > lastY && atTop(event.target, element)) {
        pullFrom = { y: lastY, time: event.timeStamp }
      }
      lastY = y
      if (pullFrom === null) {
        return
      }
      const distance = y - pullFrom.y
      if (distance < 0) {
        // Back above where the pull started: the content scrolls again.
        pullFrom = null
        steps.current.follow(0)
        return
      }
      event.preventDefault()
      steps.current.follow(distance)
    }
    const onEnd = (event: TouchEvent) => {
      if (pullFrom !== null && lastY !== null) {
        steps.current.release(lastY - pullFrom.y, event.timeStamp - pullFrom.time)
      }
      lastY = null
      pullFrom = null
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
  }, [area, open, steps])
}

// Whether nothing between the touched element and the drawer's content is scrolled down (a note being read, say).
function atTop(target: EventTarget | null, area: HTMLElement): boolean {
  for (let node = target instanceof Element ? target : null; node !== null; node = node.parentElement) {
    if (node.scrollTop > 0) {
      return false
    }
    if (node === area) {
      return true
    }
  }
  return true
}
