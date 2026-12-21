import { Dialog, Popover } from 'radix-ui'
import type { ReactElement, ReactNode, SVGProps } from 'react'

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
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Anchor className={anchorClassName}>
        <Popover.Trigger asChild>{trigger}</Popover.Trigger>
        {after}
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content {...PANEL_POPUP_PLACEMENT} className={cn(PANEL_POPUP, widthClassName)}>
          {header(<span className={PRINTED_LABEL}>{title}</span>)}
          {children}
          <Popover.Arrow asChild width={POINTER_WIDTH_PX} height={POINTER_HEIGHT_PX}>
            <Pointer />
          </Popover.Arrow>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

// Radix's pointer, its base drawn 2 units into the card: drawn edge to edge, a hairline of map showed between them.
function Pointer(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 30 10" preserveAspectRatio="none" className="overflow-visible fill-card">
      <polygon points="0,-2 30,-2 15,10" />
    </svg>
  )
}
