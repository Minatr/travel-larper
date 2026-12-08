import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'

import { AccountManager } from '../components/AccountManager.tsx'
import { PageContainer } from '../components/PageContainer.tsx'
import { TwoFactorCodeForm } from '../components/TwoFactorCodeForm.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { useRefreshedCurrentUser, useTwoFactorCode } from '../hooks/useTwoFactor.ts'
import { cn } from '../lib/utils.ts'
import { ADMIN_PATH, type TwoFactorState } from '../models/auth.ts'
import { NotFoundPage } from './NotFoundPage.tsx'

/**
 * The admin panel, behind a two-factor code. A user who is not an admin gets the not found page, as for any unknown
 * URL; a visitor is sent to the login page.
 */
export function AdminPage() {
  const { state } = useAuth()

  switch (state.status) {
    case 'loading':
      return null
    case 'anonymous':
      return <Navigate to={`/login?redirect=${ADMIN_PATH}`} replace />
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

  switch (twoFactor) {
    case 'verified':
      return <AdminPanel ownId={ownId} />
    case 'not_enrolled':
      return <TwoFactorNotEnrolledCard />
    default:
      return <TwoFactorVerificationCard />
  }
}

function AdminPanel({ ownId }: { ownId: string }) {
  const { t } = useTranslation()

  return (
    <PaperCard title={t('admin.title')} wide>
      <AccountManager ownId={ownId} />
    </PaperCard>
  )
}

// The enrollment only runs on the server, so that a stolen password is not enough to tie a phone to the account.
function TwoFactorNotEnrolledCard() {
  const { t } = useTranslation()

  return (
    <PaperCard title={t('admin.twoFactor.notEnrolledTitle')}>
      <p className="text-card-muted-foreground">{t('admin.twoFactor.notEnrolledMessage')}</p>
    </PaperCard>
  )
}

function TwoFactorVerificationCard() {
  const { t } = useTranslation()
  const code = useTwoFactorCode()

  return (
    <PaperCard title={t('admin.twoFactor.verifyTitle')}>
      <p className="mb-4 text-card-muted-foreground">{t('admin.twoFactor.verifyIntro')}</p>
      <TwoFactorCodeForm state={code.state} submitLabel={t('admin.twoFactor.verify')} onSubmit={code.submit} />
    </PaperCard>
  )
}

// The two-factor screens are narrow forms; the panel takes the whole column.
function PaperCard({ title, wide = false, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <PageContainer>
      <section
        className={cn('rounded-lg border bg-card p-6 text-card-foreground shadow-sm', !wide && 'mx-auto max-w-sm')}
      >
        <h1 className="mb-2 text-xl font-semibold">{title}</h1>
        {children}
      </section>
    </PageContainer>
  )
}
