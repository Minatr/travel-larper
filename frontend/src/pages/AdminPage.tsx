import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'

import { PageContainer } from '../components/PageContainer.tsx'
import { TwoFactorCodeForm } from '../components/TwoFactorCodeForm.tsx'
import { Button } from '../components/ui/button.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { useRefreshedCurrentUser, useTwoFactorCode, useTwoFactorEnrollment } from '../hooks/useTwoFactor.ts'
import { cn } from '../lib/utils.ts'
import { ADMIN_PATH, type TwoFactorState } from '../models/auth.ts'
import { confirmTwoFactorEnrollment, verifyTwoFactorCode } from '../services/auth.ts'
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
      return state.user.role === 'admin' ? <AdminArea twoFactor={state.user.twoFactor} /> : <NotFoundPage />
  }
}

function AdminArea({ twoFactor }: { twoFactor: TwoFactorState | undefined }) {
  useRefreshedCurrentUser()

  switch (twoFactor) {
    case 'verified':
      return <AdminPanel />
    case 'not_enrolled':
      return <TwoFactorEnrollmentCard />
    default:
      return <TwoFactorVerificationCard />
  }
}

function AdminPanel() {
  const { t } = useTranslation()

  return (
    <PaperCard title={t('admin.title')} wide>
      <p className="text-card-muted-foreground">{t('admin.empty')}</p>
    </PaperCard>
  )
}

function TwoFactorEnrollmentCard() {
  const { t } = useTranslation()
  const enrollment = useTwoFactorEnrollment()
  const code = useTwoFactorCode(confirmTwoFactorEnrollment)

  return (
    <PaperCard title={t('admin.twoFactor.enrollTitle')}>
      <p className="mb-4 text-card-muted-foreground">{t('admin.twoFactor.enrollIntro')}</p>
      {enrollment.state.kind === 'ready' ? (
        <>
          <img
            src={enrollment.state.enrollment.qrCode}
            alt={t('admin.twoFactor.qrCodeAlt')}
            className="mx-auto mb-4 size-56 rounded-md bg-white p-2"
          />
          <p className="mb-1 text-sm text-card-muted-foreground">{t('admin.twoFactor.manualKey')}</p>
          {/* select-all: one tap selects the whole key, to copy it into the app. */}
          <p className="mb-6 font-mono text-sm break-all select-all">{enrollment.state.enrollment.secret}</p>
          <TwoFactorCodeForm state={code.state} submitLabel={t('admin.twoFactor.enable')} onSubmit={code.submit} />
        </>
      ) : (
        <>
          {enrollment.state.kind === 'failed' && (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {t('admin.twoFactor.errors.generic')}
            </p>
          )}
          <Button
            type="button"
            disabled={enrollment.state.kind === 'starting'}
            onClick={() => void enrollment.start()}
            className="min-h-11 w-full"
          >
            {t('admin.twoFactor.start')}
          </Button>
        </>
      )}
    </PaperCard>
  )
}

function TwoFactorVerificationCard() {
  const { t } = useTranslation()
  const code = useTwoFactorCode(verifyTwoFactorCode)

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
