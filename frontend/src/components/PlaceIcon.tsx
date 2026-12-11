import type { CSSProperties } from 'react'

import { categoryColor, PLACE_ICON_COLOR, shownCategory } from '../lib/placeCategories.ts'
import { PLACE_ICONS } from '../lib/placeIcons.ts'
import { cn } from '../lib/utils.ts'

/** A category's round dot: its color and icon, as on its pins. `small` for lists packed tight. */
export function PlaceDot({ category, small = false }: { category: string; small?: boolean }) {
  const Icon = PLACE_ICONS[shownCategory(category)]
  return (
    <span
      aria-hidden
      style={{ '--dot': categoryColor(category) } as CSSProperties}
      className={cn('grid shrink-0 place-items-center rounded-full bg-(--dot)', small ? 'size-[22px]' : 'size-[30px]')}
    >
      <Icon color={PLACE_ICON_COLOR} strokeWidth={2.2} className={small ? 'size-3' : 'size-[15px]'} />
    </span>
  )
}
