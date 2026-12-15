import { LogIn } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'

import { useShownCountry } from '../hooks/useShownCountry.ts'
import { linkStateOver } from '../lib/authLinkState.ts'
import { redirectQuery } from '../lib/redirect.ts'
import { Button } from './ui/button.tsx'

/**
 * Asks a visitor to log in for what the panel would show them: their notes, their places. Both links open their tag
 * over the country page, which stays behind it, and come back to the page they left. `compact`, for a small card over
 * the map: no frame of its own, and the two links side by side.
 */
export function SignInInvite({ message, compact = false }: { message: string; compact?: boolean }) {
  const { t } = useTranslation()
  const { pathname, search } = useLocation()
  const redirect = redirectQuery(pathname + search)
  // Printed as it opens, like from the account button.
  const state = linkStateOver(useShownCountry(), { print: true })

  if (compact) {
    return (
      <div>
        <p className="flex items-center gap-2.5 text-sm font-semibold">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-card-foreground/8">
            <LogIn aria-hidden className="size-4" />
          </span>
          {message}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button asChild className="min-h-10 px-2 text-[0.8125rem]">
            <Link to={`/login${redirect}`} state={state}>
              {t('signInInvite.login')}
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="min-h-10 border-primary bg-transparent px-2 text-[0.8125rem] text-card-foreground hover:bg-card-foreground/8"
          >
            <Link to={`/register${redirect}`} state={state}>
              {t('signInInvite.createAccount')}
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-1.5 rounded-lg bg-card-foreground/6 p-3">
      <p className="mb-2.5 text-[0.8125rem]">{message}</p>
      <Button asChild className="min-h-11 w-full">
        <Link to={`/login${redirect}`} state={state}>
          {t('signInInvite.login')}
        </Link>
      </Button>
      <p className="mt-1.5 text-center text-[0.8125rem] text-card-muted-foreground">
        {t('signInInvite.noAccount')}{' '}
        <Link
          to={`/register${redirect}`}
          state={state}
          className="font-semibold text-card-foreground underline underline-offset-2"
        >
          {t('signInInvite.register')}
        </Link>
      </p>
    </div>
  )
}
