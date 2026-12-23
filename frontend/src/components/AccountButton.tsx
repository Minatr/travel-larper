import { UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'

import { useAuth } from '../hooks/useAuth.ts'
import { useShownCountry } from '../hooks/useShownCountry.ts'
import { linkStateOver } from '../lib/authLinkState.ts'
import { initialOf } from '../lib/passport.ts'
import { PROFILE_PATH } from '../lib/profileSections.ts'
import { redirectQuery } from '../lib/redirect.ts'
import { cn } from '../lib/utils.ts'
import { ACCOUNT_PATH } from '../models/auth.ts'
import { AccountPassport } from './AccountPassport.tsx'
import { AccountStatusMark } from './AccountStatusMark.tsx'

/** The pages that log in: never a redirect to themselves. */
const AUTH_PATHS = ['/login', '/register']

// 48 px: above the 44 px minimum touch target, and big enough to spot in the corner.
const squareClass =
  'flex size-12 items-center justify-center rounded-[10px] shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

// The account on a phone: the passport is for computers.
const phoneSquareClass = cn(squareClass, 'sm:hidden')

/**
 * The account, top right of the header, with no text. A visitor gets a paper icon leading to the login page. An active
 * user gets, on a computer, the edge of a passport opening on the profile's sections (AccountPassport); on a phone,
 * their initial leading to the profile page. An account that is not active gets the same passport, with fewer lines,
 * and wears a paper mark with its status; on a phone, its initial leads to the page telling why it is blocked. Logging
 * in brings back to the page it started from. `gone`: hidden with the header's labels (Layout).
 */
export function AccountButton({ gone }: { gone: boolean }) {
  const { t } = useTranslation()
  const { state } = useAuth()
  // From the login or sign-up page, the redirect it already carries is kept.
  const { pathname, search } = useLocation()
  const loginTarget = AUTH_PATHS.includes(pathname) ? `/login${search}` : `/login${redirectQuery(pathname + search)}`
  // From a tag over a country page, the tag opened stays over it.
  const over = useShownCountry()

  switch (state.status) {
    case 'loading':
      // Holds the place, so the header does not jump once the answer comes.
      return <span aria-hidden className="size-12" />
    case 'anonymous':
      return (
        <Link
          to={loginTarget}
          state={linkStateOver(over, { print: true })}
          aria-label={t('nav.login')}
          className={cn(squareClass, 'bg-card text-card-foreground')}
        >
          <UserRound aria-hidden className="size-6" />
        </Link>
      )
    case 'authenticated': {
      const { user } = state
      return (
        <>
          {/* On a phone, straight to the profile, or to the page telling an inactive account why it is blocked. */}
          {user.status === 'active' ? (
            <Link
              to={PROFILE_PATH}
              aria-label={t('accountPassport.profile')}
              className={cn(phoneSquareClass, 'tag-title bg-primary text-xl text-primary-foreground ring-2 ring-card')}
            >
              {user.photoUrl === undefined ? (
                initialOf(user.displayName)
              ) : (
                <img src={user.photoUrl} alt="" className="size-full rounded-[10px] object-cover" />
              )}
            </Link>
          ) : (
            <Link
              to={ACCOUNT_PATH}
              aria-label={t('nav.accountInactive', {
                name: user.displayName,
                status: t(`account.${user.status}.menu`),
              })}
              className={cn(
                phoneSquareClass,
                'tag-title relative bg-primary text-xl text-primary-foreground ring-2 ring-card',
              )}
            >
              {initialOf(user.displayName)}
              <AccountStatusMark status={user.status} className="-top-1.5 -right-1.5" />
            </Link>
          )}
          <AccountPassport user={user} gone={gone} />
        </>
      )
    }
  }
}
