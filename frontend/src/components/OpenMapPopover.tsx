import { ArrowRight } from 'lucide-react'
import { Popover } from 'radix-ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { countryName } from '../lib/countryName.ts'
import { cn } from '../lib/utils.ts'
import { Flag } from './Flag.tsx'

/**
 * A name in a register of the profile (`children`), asking before leaving the profile for a country's map (`to`): a
 * small dark card, standing out on the page, with the country's flag and name and a line of `detail`. `label` names the
 * card for screen readers, as a question.
 */
export function OpenMapPopover({
  country,
  detail,
  to,
  label,
  className,
  children,
}: {
  country: string
  detail: string
  to: string
  label: string
  className?: string
  children: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  return (
    <Popover.Root>
      <Popover.Trigger
        className={cn(
          'tag-title min-w-0 truncate text-left leading-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          className,
        )}
      >
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-label={label}
          className="tag-appear z-50 w-60 rounded-lg bg-primary p-3 text-primary-foreground shadow-[0_14px_30px_rgb(0_0_0/0.45)]"
        >
          <div className="flex items-center gap-2">
            <Flag code={country} className="h-3.5 w-[1.125rem]" />
            <span className="tag-title min-w-0 truncate text-base leading-none">
              {countryName(country, i18n.language)}
            </span>
          </div>
          <p className="mt-1 truncate text-xs text-primary-foreground/70">{detail}</p>
          <div className="mt-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void navigate(to)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-card px-3 text-sm font-semibold text-card-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t('profile.places.openMap')}
              <ArrowRight aria-hidden className="size-4 text-ink" />
            </button>
            <Popover.Close className="min-h-9 rounded-md px-2.5 text-sm text-primary-foreground/75 hover:text-primary-foreground">
              {t('profile.places.cancel')}
            </Popover.Close>
          </div>
          <Popover.Arrow className="fill-primary" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
