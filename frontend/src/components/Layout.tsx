import { Ban, CircleX, Hourglass, LogIn, LogOut, ShieldCheck } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLocation, useMatch } from 'react-router'

import { useAuth } from '../hooks/useAuth.ts'
import { redirectQuery } from '../lib/redirect.ts'
import { cn } from '../lib/utils.ts'
import { ACCOUNT_PATH, ADMIN_PATH, type InactiveAccountStatus } from '../models/auth.ts'
import { AuthProvider } from './AuthProvider.tsx'
import { HeaderContext } from './headerContext.ts'
import { LanguageSwitcher } from './LanguageSwitcher.tsx'

const headerLabelClass =
  'tag-title flex min-h-11 min-w-11 items-center justify-center rounded-md bg-card px-3 text-base text-card-muted-foreground shadow-lg hover:text-card-foreground'

/**
 * Frame shared by every page: a header floating over the page, so the globe runs under it up to the top of the screen.
 * It is no bar, just paper labels (CLAUDE.md, Direction artistique): the logo, a small luggage tag, the log in or log
 * out action and the language switch. Text pages leave room for it with PageContainer. There is no logo on the globe
 * and its country pages: the globe is the home page, the search takes its corner, and a country page has its own way
 * back. A page can also hide all the labels (HeaderContext).
 */
export function Layout() {
  const { t } = useTranslation()
  // Both hooks always run: no `||` between them.
  const onGlobeHome = useMatch('/') !== null
  const onCountryPage = useMatch('/countries/:code') !== null
  const onGlobe = onGlobeHome || onCountryPage
  const [hiddenByPage, setHiddenByPage] = useState(false)
  const logoGone = onGlobe || hiddenByPage

  return (
    <AuthProvider>
      <div className="relative flex min-h-dvh flex-col">
        {/* Clicks between the labels reach the globe below. */}
        <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-3 pl-[max(1rem,env(safe-area-inset-left))]">
          {/*
            Drooping to the right, like a tag hanging from its eyelet; smaller on a phone, where it would hide the globe
            (its padding keeps a 44 px touch target around the smaller label). Out of reach once gone.
          */}
          <Link
            to="/"
            inert={logoGone}
            className={cn(
              'pointer-events-auto origin-left rotate-2 py-1.5 drop-shadow-lg sm:py-0 transition duration-300 ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring',
              logoGone && '-translate-y-20 -rotate-6 opacity-0',
            )}
          >
            <span className="tag-label-left tag-title flex min-h-8 items-center gap-2 bg-card pr-3 pl-3.5 text-sm tracking-wide text-card-foreground sm:min-h-11 sm:gap-2.5 sm:pr-3.5 sm:pl-4 sm:text-lg">
              <span aria-hidden className="size-2 rounded-full bg-background ring-2 ring-ink" />
              {t('app.name')}
            </span>
          </Link>
          <nav
            inert={hiddenByPage}
            className={cn(
              'pointer-events-auto flex items-center gap-2 transition duration-300 ease-out motion-reduce:transition-none',
              hiddenByPage && '-translate-y-20 opacity-0',
            )}
          >
            <AccountAction />
            <LanguageSwitcher />
          </nav>
        </header>
        <main className="flex flex-1 flex-col">
          {/* React Router renders here the page that matches the URL. */}
          <HeaderContext value={setHiddenByPage}>
            <Outlet />
          </HeaderContext>
        </main>
      </div>
    </AuthProvider>
  )
}

/** The pages that log in: never a redirect to themselves. */
const AUTH_PATHS = ['/login', '/register']

function AccountAction() {
  const { t } = useTranslation()
  const { state, signOut } = useAuth()
  // Logged in from a country's map, back on it rather than on the globe. From the login or sign-up page, the redirect
  // it already carries is kept.
  const { pathname, search } = useLocation()
  const loginTarget = AUTH_PATHS.includes(pathname) ? `/login${search}` : `/login${redirectQuery(pathname + search)}`

  switch (state.status) {
    case 'loading':
      return null
    case 'anonymous':
      return (
        <Link to={loginTarget} className={headerLabelClass}>
          <AccountLabel icon={<LogIn />} text={t('nav.login')} />
        </Link>
      )
    case 'authenticated':
      return (
        <>
          {state.user.role === 'admin' && (
            <Link to={ADMIN_PATH} className={headerLabelClass}>
              <AccountLabel icon={<ShieldCheck />} text={t('nav.admin')} />
            </Link>
          )}
          {state.user.status !== 'active' && <AccountStatusBadge status={state.user.status} />}
          <button type="button" onClick={() => void signOut()} className={headerLabelClass}>
            <AccountLabel icon={<LogOut />} text={t('nav.logout')} />
          </button>
        </>
      )
  }
}

const statusIcons: Record<InactiveAccountStatus, ReactNode> = {
  pending: <Hourglass />,
  refused: <CircleX />,
  suspended: <Ban />,
}

// Brings an inactive account back to the page that tells it why it is blocked, e.g. after a reload.
function AccountStatusBadge({ status }: { status: InactiveAccountStatus }) {
  const { t } = useTranslation()

  return (
    <Link to={ACCOUNT_PATH} className={headerLabelClass}>
      <AccountLabel icon={statusIcons[status]} text={t(`account.badge.${status}`)} />
    </Link>
  )
}

// An icon on a phone, where the text would not fit next to the logo and the language switch; the text stays readable
// by screen readers.
function AccountLabel({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <>
      <span aria-hidden className="sm:hidden [&_svg]:size-5">
        {icon}
      </span>
      <span className="sr-only sm:not-sr-only">{text}</span>
    </>
  )
}
