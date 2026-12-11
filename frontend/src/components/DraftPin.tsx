import { Check, type LucideIcon, Plus, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PLACE_ICONS } from '../lib/placeIcons.ts'
import { cn } from '../lib/utils.ts'
import type { PlaceCategory } from '../models/place.ts'

/** The drop of the map's pins (usePlacePins), its tip at the bottom: a circle of 15 px, 24 px above the tip. */
const DROP_PATH = 'M24 46 L12.29 31.38 A15 15 0 1 1 35.71 31.38 Z'
/** The badges' places, as on the map's pins (usePlacePins): left for the star, right for the check, in pixels. */
const STAR_LEFT_PX = 9
const CHECK_LEFT_PX = 39
/** A badge's size: a circle of 8.5 px around a point 9 px below the pin's top. */
const BADGE_SIZE_PX = 17

/**
 * The pin of a place being added, in the selection's turquoise: a "+" until its category is chosen, then that
 * category's icon, with the same badges as the map's pins (a star to do absolutely, a check once visited). A hand
 * cursor while it can be dragged. `enlarged` for a place being changed: as big as the selected place's pin it takes
 * over (usePlacePins), grown from its tip.
 */
export function DraftPin({
  category,
  mustDo,
  visited,
  draggable,
  enlarged,
}: {
  category: PlaceCategory | null
  mustDo: boolean
  visited: boolean
  draggable: boolean
  enlarged: boolean
}) {
  const { t } = useTranslation()
  const Icon = category === null ? Plus : PLACE_ICONS[category]
  return (
    <div
      role="img"
      aria-label={t('placeDraft.pin')}
      className={cn(
        'relative h-[46px] w-12 drop-shadow-[0_2px_4px_rgb(0_0_0/0.5)]',
        enlarged && 'origin-bottom scale-150',
        draggable && 'cursor-grab active:cursor-grabbing',
      )}
    >
      <svg aria-hidden viewBox="0 0 48 46" className="absolute inset-0 size-full overflow-visible">
        <path d={DROP_PATH} className="fill-selection stroke-[rgb(13_15_19/0.55)]" strokeWidth={2} />
      </svg>
      <Icon aria-hidden strokeWidth={2.6} className="absolute top-[14px] left-4 size-4 text-selection-foreground" />
      {mustDo && <PinBadge icon={Star} left={STAR_LEFT_PX} filled />}
      {visited && <PinBadge icon={Check} left={CHECK_LEFT_PX} />}
    </div>
  )
}

// A round paper badge at the top of the pin, centered `left` pixels from its left edge: drawn like usePlacePins's.
function PinBadge({ icon: Icon, left, filled = false }: { icon: LucideIcon; left: number; filled?: boolean }) {
  return (
    <span
      aria-hidden
      style={{ left: left - BADGE_SIZE_PX / 2 }}
      className="absolute top-[0.5px] grid size-[17px] place-items-center rounded-full bg-card text-card-foreground shadow-[0_1px_3px_rgb(0_0_0/0.45)]"
    >
      <Icon className="size-[11px]" strokeWidth={filled ? 2 : 3.2} fill={filled ? 'currentColor' : 'none'} />
    </span>
  )
}
