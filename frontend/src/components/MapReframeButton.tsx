import { Scan } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PAPER_CARD } from '../lib/paperStyles.ts'
import { cn } from '../lib/utils.ts'

/**
 * "Reframe", over the map's bottom right corner once the user moved it: glides back to the whole of `name` (the
 * country, or the territory open). Above the map's credit button, and with it above the drawer on a phone.
 */
export function MapReframeButton({ name, onReframe }: { name: string; onReframe: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onReframe}
      aria-label={t('country.reframe', { name })}
      className={cn(
        PAPER_CARD,
        'tag-appear absolute right-2.5 bottom-[calc(2.75rem+var(--bottom-drawer-height,0px))] z-10 inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 py-0 text-sm font-semibold shadow-xl transition-[bottom] duration-300 ease-out hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none sm:bottom-11',
      )}
    >
      <Scan aria-hidden className="size-4" />
      {t('country.reframeShort')}
    </button>
  )
}
