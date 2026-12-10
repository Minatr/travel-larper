import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PLACE_ICONS } from '../lib/placeIcons.ts'
import { cn } from '../lib/utils.ts'
import type { PlaceCategory } from '../models/place.ts'

/** The drop of the map's pins (usePlacePins), its tip at the bottom: a circle of 15 px, 24 px above the tip. */
const DROP_PATH = 'M24 46 L12.29 31.38 A15 15 0 1 1 35.71 31.38 Z'

/**
 * The pin of a place being added, in the selection's turquoise: a "+" until its category is chosen, then that
 * category's icon. A hand cursor while it can be dragged.
 */
export function DraftPin({ category, draggable }: { category: PlaceCategory | null; draggable: boolean }) {
  const { t } = useTranslation()
  const Icon = category === null ? Plus : PLACE_ICONS[category]
  return (
    <div
      role="img"
      aria-label={t('placeDraft.pin')}
      className={cn(
        'relative h-[46px] w-12 drop-shadow-[0_2px_4px_rgb(0_0_0/0.5)]',
        draggable && 'cursor-grab active:cursor-grabbing',
      )}
    >
      <svg aria-hidden viewBox="0 0 48 46" className="absolute inset-0 size-full overflow-visible">
        <path d={DROP_PATH} className="fill-selection stroke-[rgb(13_15_19/0.55)]" strokeWidth={2} />
      </svg>
      <Icon aria-hidden strokeWidth={2.6} className="absolute top-[14px] left-4 size-4 text-selection-foreground" />
    </div>
  )
}
