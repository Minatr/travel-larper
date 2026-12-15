import { useTranslation } from 'react-i18next'

const TODO_ROWS = 4
const FIGURES = 4

/**
 * The admin panel closed, behind the two-factor tag on a computer: its landing page, the overview, emptied of anything
 * and faded, with a "sealed" stamp. Shows what the code opens without showing anything of it.
 */
export function SealedPanel() {
  const { t } = useTranslation()

  return (
    <div
      aria-hidden
      className="pointer-events-none relative hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-start gap-5 opacity-50 sm:grid"
    >
      <div className="rounded-xl bg-card px-5 pt-1.5 pb-3 shadow-[0_18px_40px_rgb(0_0_0/0.5)]">
        <div className="h-12 border-b-[1.5px] border-card-foreground/20" />
        {Array.from({ length: TODO_ROWS }, (_, row) => (
          <div key={row} className="flex h-16 items-center gap-3.5 border-b border-card-foreground/8">
            <span className="size-9 rounded-[10px] bg-card-foreground/10" />
            <span
              className="h-2.5 rounded-full bg-card-foreground/10"
              style={{ width: `${160 + ((row * 53) % 140)}px` }}
            />
            <span className="ml-auto h-9 w-16 rounded-lg bg-card-foreground/10" />
          </div>
        ))}
      </div>
      <div className="rounded-xl bg-card px-5 pt-1.5 pb-5 shadow-[0_18px_40px_rgb(0_0_0/0.5)]">
        <div className="h-12 border-b-[1.5px] border-card-foreground/20" />
        <div className="grid grid-cols-2 gap-5 pt-5">
          {Array.from({ length: FIGURES }, (_, figure) => (
            <div key={figure}>
              <span className="block h-8 w-20 rounded-md bg-card-foreground/10" />
              <span className="mt-2 block h-2.5 w-28 rounded-full bg-card-foreground/10" />
            </div>
          ))}
        </div>
      </div>
      <span className="tag-title absolute top-24 right-16 -rotate-8 rounded-lg border-4 border-double border-ink px-4.5 py-2 text-5xl tracking-[0.08em] text-ink opacity-80">
        {t('admin.sealed')}
      </span>
    </div>
  )
}
