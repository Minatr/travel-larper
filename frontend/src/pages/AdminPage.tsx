import { Lock } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router'

import { AdminTopBar } from '../components/AdminTopBar.tsx'
import { SealedPanel } from '../components/SealedPanel.tsx'
import { TwoFactorCodeForm } from '../components/TwoFactorCodeForm.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { useRefreshedCurrentUser, useTwoFactorCode } from '../hooks/useTwoFactor.ts'
import { redirectQuery } from '../lib/redirect.ts'
import type { AdminOutletContext } from '../models/admin.ts'
import type { TwoFactorState } from '../models/auth.ts'
import { NotFoundPage } from './NotFoundPage.tsx'

/**
 * The admin panel, behind a two-factor code: its frame, and the section of the URL inside. A user who is not an admin
 * gets the not found page, as for any unknown URL; a visitor is sent to the login page, then back to this very page.
 */
export function AdminPage() {
  const { state } = useAuth()
  const location = useLocation()

  switch (state.status) {
    case 'loading':
      return null
    case 'anonymous':
      return <Navigate to={`/login${redirectQuery(location.pathname + location.search)}`} replace />
    case 'authenticated':
      return state.user.role === 'admin' ? (
        <AdminArea ownId={state.user.id} twoFactor={state.user.twoFactor} />
      ) : (
        <NotFoundPage />
      )
  }
}

function AdminArea({ ownId, twoFactor }: { ownId: string; twoFactor: TwoFactorState | undefined }) {
  useRefreshedCurrentUser()
  const open = twoFactor === 'verified'

  // The panel takes the screen and never scrolls as a whole: the top bar stays, the section below scrolls on its own
  // (or, for the accounts, only their list).
  return (
    <div className="globe-space flex h-dvh flex-col pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-4">
      <div className="shrink-0 px-[max(1rem,env(safe-area-inset-left))] sm:px-5">
        <AdminTopBar withSections={open} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-[max(1rem,env(safe-area-inset-left))] pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:pt-5">
        {open ? <AdminBody ownId={ownId} /> : <AdminGate twoFactor={twoFactor} />}
      </div>
    </div>
  )
}

function AdminBody({ ownId }: { ownId: string }) {
  const context: AdminOutletContext = { ownId }

  return <Outlet context={context} />
}

// The tag sits over the sealed panel on a computer, alone on a phone, like the login tag.
function AdminGate({ twoFactor }: { twoFactor: TwoFactorState | undefined }) {
  return (
    <div className="relative">
      <SealedPanel />
      <div className="mt-8 flex justify-center sm:absolute sm:inset-x-0 sm:top-40 sm:mt-0">
        {twoFactor === 'not_enrolled' ? <TwoFactorNotEnrolledTag /> : <TwoFactorVerificationTag />}
      </div>
    </div>
  )
}

// The enrollment only runs on the server, so that a stolen password is not enough to tie a phone to the account.
function TwoFactorNotEnrolledTag() {
  const { t } = useTranslation()

  return (
    <GateTag title={t('admin.twoFactor.notEnrolledTitle')}>
      <p className="text-sm text-card-muted-foreground">{t('admin.twoFactor.notEnrolledMessage')}</p>
    </GateTag>
  )
}

function TwoFactorVerificationTag() {
  const { t } = useTranslation()
  const code = useTwoFactorCode()

  return (
    <GateTag title={t('admin.twoFactor.verifyTitle')}>
      <p className="mb-4 text-sm text-card-muted-foreground">{t('admin.twoFactor.verifyIntro')}</p>
      <TwoFactorCodeForm
        state={code.state}
        submitLabel={t('admin.twoFactor.verify')}
        onSubmit={code.submit}
        autoFocus
      />
      <p className="mt-4 flex gap-1.5 border-t border-card-foreground/12 pt-3 text-xs text-card-muted-foreground">
        <Lock aria-hidden className="mt-px size-3.5 shrink-0" />
        {t('admin.twoFactor.why')}
      </p>
    </GateTag>
  )
}

// A luggage tag: cut corners and eyelet on the left, an ink edge on the right. The shadow is on the parent, as
// clip-path would clip it.
function GateTag({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation()

  return (
    <div className="tag-appear w-full max-w-sm drop-shadow-[0_18px_30px_rgb(0_0_0/0.65)]">
      <section className="tag-shape-left relative border-r-[6px] border-ink bg-card py-5 pr-5 pl-11 text-card-foreground">
        <span
          aria-hidden
          className="absolute top-1/2 left-4 size-3.5 -translate-y-1/2 rounded-full bg-background ring-[3px] ring-ink"
        />
        <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-ink uppercase">
          {t('admin.twoFactor.restricted')}
        </p>
        <h2 className="tag-title mt-1 mb-2 text-2xl leading-none">{title}</h2>
        {children}
      </section>
    </div>
  )
}
