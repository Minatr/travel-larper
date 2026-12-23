/** Small printed labels, in the ink: decoration, never clickable. */
export const PRINTED_LABEL = 'text-[0.625rem] font-semibold tracking-[0.18em] text-ink uppercase'

/**
 * A paper panel over a country's map: on a phone, a drawer along the bottom; on a computer, a card at the top left,
 * as tall as its content.
 */
export const PAPER_PANEL = [
  'absolute inset-x-0 bottom-0 z-10 flex flex-col rounded-t-2xl bg-card pb-[env(safe-area-inset-bottom,0px)] text-card-foreground shadow-[0_-10px_30px_rgb(0_0_0/0.5)]',
  'sm:inset-x-auto sm:top-4 sm:bottom-auto sm:left-4 sm:w-[300px] sm:rounded-xl sm:pb-0 sm:shadow-2xl 2xl:w-[340px]',
].join(' ')

// The panel on a computer, as PAPER_PANEL places it: 1rem from the left, 300px wide, 340px from Tailwind's 2xl.
const PANEL_LEFT_PX = 16
const PANEL_WIDTH_PX = 300
const WIDE_PANEL_WIDTH_PX = 340
const WIDE_SCREEN_MIN_PX = 1536

/** On a computer `screenWidth` wide, how far from the left edge the country's panel reaches, in pixels. */
export function panelReachPx(screenWidth: number): number {
  return PANEL_LEFT_PX + (screenWidth >= WIDE_SCREEN_MIN_PX ? WIDE_PANEL_WIDTH_PX : PANEL_WIDTH_PX)
}

/** A small paper card floating over the map, with a question or a message. */
export const PAPER_CARD = 'rounded-xl bg-card p-3.5 text-card-foreground shadow-2xl'

/** A secondary button on paper: outlined in the action's black. */
export const OUTLINE_BUTTON =
  'min-h-11 flex-1 border-primary bg-transparent text-card-foreground hover:bg-card-foreground/8'

/** A secondary action printed on a page of the profile: outlined, black like any button, as wide as its text. */
export const PAGE_OUTLINE_BUTTON =
  'inline-flex min-h-10 items-center gap-2 rounded-md border-[1.5px] border-card-foreground px-3 text-sm font-semibold hover:bg-card-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
