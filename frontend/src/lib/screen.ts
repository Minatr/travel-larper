/** Short screens, as the `short:` variant of index.css: keep both in step. */
const SHORT_SCREEN_QUERY = '(max-height: 700px)'

/** Whether the screen is short (a small phone). */
export function isShortScreen(): boolean {
  return window.matchMedia(SHORT_SCREEN_QUERY).matches
}

/** The system setting "reduce motion", as Tailwind's `motion-reduce:`. */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** Whether the user asked their system to reduce motion. */
export function prefersReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches
}

/** Screens without a mouse to hover with: phones and tablets, where a long press stands for a right click. */
const TOUCH_SCREEN_QUERY = '(hover: none)'

/** Whether the screen is touched rather than pointed at with a mouse. */
export function isTouchScreen(): boolean {
  return window.matchMedia(TOUCH_SCREEN_QUERY).matches
}

/** Narrower than this, in CSS pixels, the screen is a phone's: Tailwind's sm breakpoint, where the layouts change. */
export const PHONE_MAX_WIDTH_PX = 640

/** Whether the window is a phone's width, below Tailwind's sm breakpoint. */
export function isPhoneWidth(): boolean {
  return window.innerWidth < PHONE_MAX_WIDTH_PX
}
