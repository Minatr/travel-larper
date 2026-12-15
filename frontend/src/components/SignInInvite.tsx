import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'

import { useShownCountry } from '../hooks/useShownCountry.ts'
import { linkStateOver } from '../lib/authLinkState.ts'
import { redirectQuery } from '../lib/redirect.ts'
import { Button } from './ui/button.tsx'

/**
 * Asks a visitor to log in for what the panel would show them: their notes now, their places and searches later. Both
 * links open their tag over the country page, which stays behind it, and come back to the page they left.
 */
export function SignInInvite({ message }: { message: string }) {
  const { t } = useTranslation()
  const { pathname, search } = useLocation()
  const redirect = redirectQuery(pathname + search)
  // Printed as it opens, like from the account button.
  const state = linkStateOver(useShownCountry(), { print: true })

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
