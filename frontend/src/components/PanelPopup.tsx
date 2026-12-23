import { Dialog, Popover } from 'radix-ui'
import { useRef } from 'react'
import type { ReactElement, ReactNode, RefObject, SVGProps } from 'react'

import { PANEL_POPUP, PANEL_POPUP_PLACEMENT, POINTER_HEIGHT_PX, POINTER_WIDTH_PX } from '../lib/panelPopup.ts'
import { PRINTED_LABEL } from '../lib/paperStyles.ts'
import { isPhoneWidth } from '../lib/screen.ts'
import { cn } from '../lib/utils.ts'

/** Props of {@link PanelMenu}. */
type PanelMenuProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The button opening it: a `<button>`, given the menu's state. */
  trigger: ReactElement
  /** The buttons after it on the row: on a computer, the menu opens past them, off the list. */
  after?: ReactNode
  /** Printed at the top. */
  title: string
  /** At the top right, beside the title. */
  action?: ReactNode
  /** On a phone, at the bottom: the screen behind is dimmed, so the way back to it. */
  footer?: ReactNode
  /** The card's width on a computer. */
  widthClassName: string
  /** The layout of the button and those after it; by default, as wide as they are. */
  anchorClassName?: string
  /** On a computer, a card lifted off a cream page by an outline and a sharper shadow: cream on cream, it vanished. */
  raised?: boolean

  children: ReactNode
}

/**
 * A menu opened from a button by the panel's right edge ("Sort", "Filter", "Explore around"). On a computer, a card
 * beside the panel, pointing at its buttons: the panel stays in sight. On a phone, a sheet over the whole screen, the
 * rest dimmed: the drawer grows and shrinks as the list does, a menu tied to it would move under the finger.
 */
export function PanelMenu({
  open,
  onOpenChange,
  trigger,
  after,
  title,
  action,
  footer,
  widthClassName,
  anchorClassName = 'flex shrink-0 gap-1.5',
  raised = false,
  children,
}: PanelMenuProps) {
  // On a phone, the title names the sheet.
  const header = (titleElement: ReactNode) => (
    <div className="mb-2 flex min-h-6 items-center justify-between gap-2">
      {titleElement}
      {action}
    </div>
  )
  if (isPhoneWidth()) {
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <span className={anchorClassName}>
          <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
          {after}
        </span>
        <Dialog.Portal>
          <Dialog.Overlay className="tag-appear fixed inset-0 z-50 bg-black/55" />
          <Dialog.Content
            aria-describedby={undefined}
            className="sheet-up fixed inset-x-0 bottom-0 z-50 rounded-t-2xl bg-card px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] text-card-foreground shadow-[0_-10px_30px_rgb(0_0_0/0.5)]"
          >
            {header(<Dialog.Title className={PRINTED_LABEL}>{title}</Dialog.Title>)}
            {children}
            {footer !== undefined && <div className="mt-4">{footer}</div>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    )
  }
  return (
    <BesideMenu
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      after={after}
      anchorClassName={anchorClassName}
    >
      <Popover.Portal>
        <Popover.Content {...PANEL_POPUP_PLACEMENT} className={cn(PANEL_POPUP, raised && RAISED, widthClassName)}>
          {header(<span className={PRINTED_LABEL}>{title}</span>)}
          {children}
          <Popover.Arrow asChild width={POINTER_WIDTH_PX} height={POINTER_HEIGHT_PX}>
            <Pointer outlined={raised} />
          </Popover.Arrow>
        </Popover.Content>
      </Popover.Portal>
    </BesideMenu>
  )
}

// The popover root, its card set beside the buttons: its right edge kept, while open, as far from the row's as when it
// opened. A button widening (a count of filters appearing) then moves nothing, whether it grows to the right (the
// register) or to the left (the map's panel, its buttons at the row's end).
function BesideMenu({
  open,
  onOpenChange,
  trigger,
  after,
  anchorClassName,
  children,
}: Pick<PanelMenuProps, 'open' | 'onOpenChange' | 'trigger' | 'after'> & {
  anchorClassName: string
  children: ReactNode
}) {
  const buttonsRef = useRef<HTMLSpanElement>(null)
  const gapAtOpen = useRef<number | null>(null)
  const gapToRow = () => {
    const buttons = buttonsRef.current
    const row = buttons?.parentElement
    if (buttons === null || row === null || row === undefined) {
      return null
    }
    return row.getBoundingClientRect().right - buttons.getBoundingClientRect().right
  }
  // A new box at each render: Radix forgets the box it was given once the trigger stops being the anchor, and takes
  // only a new one back.
  const anchor: RefObject<Measurable> = {
    current: {
      getBoundingClientRect: () => {
        const rect = buttonsRef.current?.getBoundingClientRect() ?? new DOMRect()
        const rowRight = buttonsRef.current?.parentElement?.getBoundingClientRect().right
        if (gapAtOpen.current === null || rowRight === undefined) {
          return rect
        }
        return new DOMRect(rect.x, rect.y, rowRight - gapAtOpen.current - rect.x, rect.height)
      },
    },
  }
  const changeOpen = (next: boolean) => {
    gapAtOpen.current = next ? gapToRow() : null
    onOpenChange(next)
  }
  return (
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Anchor virtualRef={anchor} />
      <span ref={buttonsRef} className={anchorClassName}>
        <Popover.Trigger asChild>{trigger}</Popover.Trigger>
        {after}
      </span>
      {children}
    </Popover.Root>
  )
}

// What Radix positions a card against: only a box.
type Measurable = { getBoundingClientRect: () => DOMRect }

// Lifted off a cream page: a dark outline and a close shadow under the soft one.
const RAISED = 'ring-1 ring-card-foreground/40 shadow-[0_2px_4px_rgb(23_25_30/0.3),0_14px_30px_rgb(23_25_30/0.35)]'

// Radix's pointer, its base drawn 2 units into the card: drawn edge to edge, a hairline of map showed between them.
// On a raised card, its two sides carry the card's outline.
function Pointer({ outlined, ...props }: SVGProps<SVGSVGElement> & { outlined: boolean }) {
  return (
    <svg {...props} viewBox="0 0 30 10" preserveAspectRatio="none" className="overflow-visible fill-card">
      <polygon points="0,-2 30,-2 15,10" />
      {outlined && (
        <polyline
          points="0,0 15,10 30,0"
          vectorEffect="non-scaling-stroke"
          className="fill-none stroke-card-foreground/40"
          strokeWidth={1}
        />
      )}
    </svg>
  )
}
