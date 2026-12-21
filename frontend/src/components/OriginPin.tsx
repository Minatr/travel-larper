import { Crosshair } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/**
 * The point the nearest places are counted from, on the map: turquoise as what is chosen, round with a crosshair so
 * that it is not taken for a place. Dragged to move it.
 */
export function OriginPin() {
  const { t } = useTranslation()
  return (
    <span
      role="img"
      aria-label={t('places.sort.point')}
      className="flex cursor-grab flex-col items-center drop-shadow-[0_3px_6px_rgb(0_0_0/0.5)] active:cursor-grabbing"
    >
      <span className="grid size-8 place-items-center rounded-full border-2 border-card bg-selection text-selection-foreground">
        <Crosshair aria-hidden className="size-4.5" />
      </span>
      <span aria-hidden className="-mt-px h-2 w-0.5 rounded-b-full bg-card" />
    </span>
  )
}
