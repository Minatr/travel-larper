import { ChevronRight, LogOut, ShieldCheck, UserRound } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'

import { useAuth } from '../hooks/useAuth.ts'
import { useLogOut } from '../hooks/useLogOut.ts'
import { useShownCountry } from '../hooks/useShownCountry.ts'
import { ACCOUNT_STATUS_LOOK } from '../lib/accountStatus.ts'
import { linkStateOver } from '../lib/authLinkState.ts'
import { initialOf } from '../lib/passport.ts'
import { PROFILE_PATH } from '../lib/profileSections.ts'
import { redirectQuery } from '../lib/redirect.ts'
import { cn } from '../lib/utils.ts'
import { ACCOUNT_PATH, ADMIN_PATH, type CurrentUser, type InactiveAccountStatus } from '../models/auth.ts'
import { AccountPassport } from './AccountPassport.tsx'

/** The pages that log in: never a redirect to themselves. */
const AUTH_PATHS = ['/login', '/register']

// 48 px: above the 44 px minimum touch target, and big enough to spot in the corner.
const squareClass =
  'flex size-12 items-center justify-center rounded-[10px] shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

// A menu line: 44 px tall, turquoise under the pointer or the keyboard.
const itemClass =
  'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2.5 outline-none data-highlighted:bg-selection data-highlighted:text-selection-foreground'

/**
 * The account, top right of the header, with no text. A visitor gets a paper icon leading to the login page. An active
 * user gets, on a computer, the edge of a passport opening on the profile's sections (AccountPassport); on a phone,
 * their initial leading to the profile page. An account that is not active wears a paper mark with its status in the
 * corner, and opens a small menu leading to the page telling why, and to the logout. Logging in brings back to the
 * page it started from. `gone`: hidden with the header's labels (Layout).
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
    case 'authenticated':
      return state.user.status === 'active' ? (
        <>
          <Link
            to={PROFILE_PATH}
            aria-label={t('accountPassport.profile')}
            className={cn(
              squareClass,
              'tag-title bg-primary text-xl text-primary-foreground ring-2 ring-card sm:hidden',
            )}
          >
            {initialOf(state.user.displayName)}
          </Link>
          <AccountPassport user={state.user} gone={gone} />
        </>
      ) : (
        <InactiveMenu user={state.user} status={state.user.status} />
      )
  }
}

function InactiveMenu({ user, status }: { user: CurrentUser; status: InactiveAccountStatus }) {
  const { t } = useTranslation()
  const logOut = useLogOut()
  const label = t('nav.accountInactive', { name: user.displayName, status: t(`account.${status}.menu`) })

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={label}
        // A cream edge, like a photo's border: black alone melted into the dark space.
        className={cn(squareClass, 'tag-title relative bg-primary text-xl text-primary-foreground ring-2 ring-card')}
      >
        {initialOf(user.displayName)}
        <StatusMark status={status} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-30 w-60 rounded-[10px] bg-card p-1.5 text-sm text-card-foreground shadow-2xl"
        >
          <DropdownMenu.Label className="px-2.5 pt-2 pb-1">
            <span className="block truncate font-semibold">{user.displayName}</span>
            <span className="block truncate text-xs text-card-muted-foreground">{user.email}</span>
          </DropdownMenu.Label>
          <StatusItem status={status} />
          {user.role === 'admin' && (
            <DropdownMenu.Item asChild className={itemClass}>
              <Link to={ADMIN_PATH}>
                <ShieldCheck aria-hidden className="size-4.5" />
                {t('nav.admin')}
              </Link>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="mx-1 my-1.5 h-px bg-card-foreground/10" />
          <DropdownMenu.Item onSelect={logOut} className={itemClass}>
            <LogOut aria-hidden className="size-4.5" />
            {t('nav.logout')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

// Paper, in the corner of the black square: the status is seen without opening the menu. The button's label says it.
function StatusMark({ status }: { status: InactiveAccountStatus }) {
  const { icon: Icon, tone } = ACCOUNT_STATUS_LOOK[status]
  return (
    <span
      aria-hidden
      className="absolute -top-1.5 -right-1.5 flex size-5.5 items-center justify-center rounded-full bg-card shadow-md ring-2 ring-primary"
    >
      <Icon className={cn('size-3.5', tone === 'ink' ? 'text-ink' : 'text-destructive')} strokeWidth={2.5} />
    </span>
  )
}

// The status, as a line of the menu leading to its page. Clickable, so in the text color, never in ink.
function StatusItem({ status }: { status: InactiveAccountStatus }) {
  const { t } = useTranslation()
  const Icon = ACCOUNT_STATUS_LOOK[status].icon
  return (
    <DropdownMenu.Item asChild className={cn(itemClass, 'font-medium')}>
      <Link to={ACCOUNT_PATH}>
        <Icon aria-hidden className="size-4.5" />
        <span className="flex-1">{t(`account.${status}.menu`)}</span>
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </DropdownMenu.Item>
  )
}
