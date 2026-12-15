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

/** A small paper card floating over the map, with a question or a message. */
export const PAPER_CARD = 'rounded-xl bg-card p-3.5 text-card-foreground shadow-2xl'

/** A secondary button on paper: outlined in the action's black. */
export const OUTLINE_BUTTON =
  'min-h-11 flex-1 border-primary bg-transparent text-card-foreground hover:bg-card-foreground/8'
