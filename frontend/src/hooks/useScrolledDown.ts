import { type RefObject, useEffect, useState } from 'react'

/** Pixels scrolled before the header folds: past a small nudge, the user is reading on. */
const FOLD_AFTER_PX = 40
/** Pixels from the top under which it unfolds again: apart from FOLD_AFTER_PX, so that it does not flicker. */
const UNFOLD_UNDER_PX = 8

/**
 * Whether the header over the element `ref` should fold, the user scrolled down to read on; it unfolds back at the
 * top. It folds only when the content overflows by more than the part that folds (`foldable`): folding would
 * otherwise make it fit, leave nothing to scroll and no way back to the top. Checked again whenever the content changes
 * size (the week of the hours unfolded). `active` false keeps it unfolded.
 */
export function useScrolledDown(
  ref: RefObject<HTMLElement | null>,
  foldable: RefObject<HTMLElement | null>,
  active: boolean,
): boolean {
  const [folded, setFolded] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (element === null || !active) {
      setFolded(false)
      return
    }
    const update = () =>
      setFolded((was) => {
        if (was) {
          return element.scrollTop > UNFOLD_UNDER_PX
        }
        const overflow = element.scrollHeight - element.clientHeight
        return element.scrollTop > FOLD_AFTER_PX && overflow > (foldable.current?.offsetHeight ?? 0)
      })
    element.addEventListener('scroll', update, { passive: true })
    // The content resized under it: scrolled back to the top by the browser, without a scroll event at times.
    const observer = new ResizeObserver(update)
    observer.observe(element)
    for (const child of element.children) {
      observer.observe(child)
    }
    return () => {
      element.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [ref, foldable, active])
  return folded
}
