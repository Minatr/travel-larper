import { ChevronLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink } from 'react-router'

import { cn } from '../lib/utils.ts'
import { ADMIN_SECTIONS } from '../models/admin.ts'
import { ADMIN_PATH } from '../models/auth.ts'

/**
 * Top of the admin panel: the way back to the globe, the title, and the sections once the panel is open. The account
 * button of the header stays at the right (Layout), so the bar leaves it room.
 */
export function AdminTopBar({ withSections }: { withSections: boolean }) {
  const { t } = useTranslation()

  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 pr-24 sm:flex-nowrap sm:pr-28">
      <Link
        to="/"
        aria-label={t('admin.backToGlobe')}
        className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-primary text-primary-foreground ring-1 ring-foreground/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <ChevronLeft aria-hidden className="size-5" />
      </Link>
      <div>
        <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
          {t('app.name')}
        </p>
        <h1 className="tag-title text-[1.75rem] leading-none sm:text-3xl">{t('admin.title')}</h1>
      </div>
      {withSections && <AdminSections />}
    </div>
  )
}

// Plain text, the chosen one underlined in turquoise: the paper folder tabs are kept for the views inside a section.
function AdminSections() {
  const { t } = useTranslation()

  return (
    <nav
      aria-label={t('admin.sections.label')}
      className="scrollbar-hidden order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:ml-auto sm:w-auto"
    >
      {ADMIN_SECTIONS.map((section) => (
        <NavLink
          key={section}
          to={section === 'overview' ? ADMIN_PATH : `${ADMIN_PATH}/${section}`}
          // The overview's URL starts every other one: it is current on its own URL only.
          end={section === 'overview'}
          className={({ isActive }) =>
            cn(
              'relative flex min-h-11 shrink-0 items-center px-3.5 text-[0.9375rem] font-semibold text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
              isActive &&
                'text-foreground after:absolute after:inset-x-3 after:bottom-1 after:h-[3px] after:rounded-full after:bg-selection',
            )
          }
        >
          {t(`admin.sections.${section}`)}
        </NavLink>
      ))}
    </nav>
  )
}
