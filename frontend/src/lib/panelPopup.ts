/*
 * The menus opened from the row of buttons over the list of places ("Sort", "Filter"): the look of their buttons and
 * cards on a computer, and where they open there. The menus themselves are PanelPopup.tsx.
 */

/**
 * A pill on the panel's paper, as the "Sort" and "Filter" buttons and the choices in their menus: turquoise once on
 * (the selection's color).
 */
export const PILL =
  'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full border border-card-foreground/25 px-3 text-[0.8125rem] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

/** A pill on: the "Filter" button with filters on. */
export const PILL_ON = 'border-selection bg-selection text-selection-foreground'

/** A pill once pressed: a filter ticked. */
export const PILL_PRESSED =
  'aria-pressed:border-selection aria-pressed:bg-selection aria-pressed:text-selection-foreground'

/** The look of a menu opened from the panel: a paper card over the map. */
export const PANEL_POPUP = 'tag-appear z-50 rounded-xl bg-card p-3 text-card-foreground shadow-2xl'

/** The pointer from a menu to what opened it. */
export const POINTER_WIDTH_PX = 18
/** How far the pointer stands out of the menu. */
export const POINTER_HEIGHT_PX = 9
// On a computer, from the panel's buttons past its 14px padding to 12px over the map, less the pointer it adds.
const BESIDE_PANEL_OFFSET_PX = 14 + 12 - POINTER_HEIGHT_PX

/**
 * Where a menu opened from the row of buttons over the list of places goes on a computer, so that the places stay in
 * sight: beside the panel, from the row's right edge.
 */
export const PANEL_POPUP_PLACEMENT = {
  side: 'right',
  align: 'start',
  sideOffset: BESIDE_PANEL_OFFSET_PX,
  collisionPadding: 8,
} as const
