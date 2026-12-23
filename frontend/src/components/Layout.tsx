import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useMatch } from 'react-router'

import { useAuth } from '../hooks/useAuth.ts'
import { useShownCountry } from '../hooks/useShownCountry.ts'
import { PROFILE_PATH } from '../lib/profileSections.ts'
import { cn } from '../lib/utils.ts'
import { AccountButton } from './AccountButton.tsx'
import { AuthProvider } from './AuthProvider.tsx'
import { HeaderContext } from './headerContext.ts'
import { PageLoading } from './PageLoading.tsx'

/**
 * Frame shared by every page: a header floating over the page, so the globe runs under it up to the top of the screen.
 * It is no bar, just paper labels (CLAUDE.md, Direction artistique): the logo, a small luggage tag, and the account
 * button. No language switch: a visitor gets the browser's language, a user the one picked in the profile. Text pages
 * leave room for it with PageContainer. There is no logo on the globe and its country pages: the globe is the home
 * page, the search takes its corner, and a country page has its own way back; nor in the admin panel and the profile,
 * which have their own way back and title. No account in the admin panel either, whose header takes its corner, nor
 * on a tag over a country, which already is the login. A page can also hide all the labels (HeaderContext).
 */
export function Layout() {
  const { t } = useTranslation()
  // Both hooks always run: no `||` between them.
  const onGlobeHome = useMatch('/') !== null
  const onCountryPage = useMatch('/countries/:code') !== null
  const onLogin = useMatch('/login') !== null
  const onRegister = useMatch('/register') !== null
  const onAccount = useMatch('/account') !== null
  const onAdmin = useMatch('/admin/*') !== null
  const onProfile = useMatch(`${PROFILE_PATH}/*`) !== null
  const onGlobe = onGlobeHome || onCountryPage
  const [hiddenByPage, setHiddenByPage] = useState(false)
  const logoGone = onGlobe || onAdmin || onProfile || hiddenByPage
  const overCountry = useShownCountry() !== null
  const onTag = onLogin || onRegister || onAccount
  // Over a country, gone under a tag, which already is the login; gone from the admin panel, whose header sits there
  // and leads back. On a phone, gone from the country page too: its search bar spans the width, and its panel invites
  // to log in; and from the profile, which it leads to.
  const accountGone = (overCountry && onTag) || onAdmin || hiddenByPage
  const accountGoneOnPhone = overCountry || onProfile
  // On a computer the login, sign-up and account tags sit in the middle of the screen, over the globe: the logo would
  // only clash with the background. On a phone it stays, above the tag.
  const logoGoneOnComputer = onTag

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
              logoGoneOnComputer && 'sm:invisible sm:-translate-y-20 sm:-rotate-6 sm:opacity-0',
            )}
          >
            <span className="tag-label-left tag-title flex min-h-8 items-center gap-2 bg-card pr-3 pl-3.5 text-sm tracking-wide text-card-foreground sm:min-h-11 sm:gap-2.5 sm:pr-3.5 sm:pl-4 sm:text-lg">
              <span aria-hidden className="size-2 rounded-full bg-background ring-2 ring-ink" />
              {t('app.name')}
            </span>
          </Link>
          <nav
            inert={accountGone}
            className={cn(
              'pointer-events-auto flex items-center gap-2 transition duration-300 ease-out motion-reduce:transition-none',
              accountGone && '-translate-y-20 opacity-0',
              accountGoneOnPhone && 'max-sm:invisible max-sm:-translate-y-20 max-sm:opacity-0',
            )}
          >
            <AccountButton gone={accountGone} />
          </nav>
        </header>
        <AuthNoticeNote />
        <main className="flex flex-1 flex-col">
          {/* React Router renders here the page that matches the URL. */}
          <HeaderContext value={setHiddenByPage}>
            {/* While a page loaded on demand (routes.ts) downloads. */}
            <Suspense fallback={<PageLoading />}>
              <Outlet />
            </Suspense>
          </HeaderContext>
        </main>
      </div>
    </AuthProvider>
  )
}

const NOTICE_TEXT = {
  signedIn: 'nav.loggedIn',
  signedOut: 'nav.loggedOut',
  accountDeleted: 'nav.accountDeleted',
} as const

// Confirms a login, a logout or a deletion of the account. Always there, empty when silent: a live region only reads
// out what changes inside it.
function AuthNoticeNote() {
  const { t } = useTranslation()
  const { notice } = useAuth()

  return (
    <p
      role="status"
      className="pointer-events-none absolute inset-x-0 top-20 z-10 flex justify-center px-4 text-sm font-medium"
    >
      {notice !== null && (
        <span className="tag-appear rounded-md bg-card px-3 py-2 text-card-foreground shadow-lg">
          {t(NOTICE_TEXT[notice])}
        </span>
      )}
    </p>
  )
}
