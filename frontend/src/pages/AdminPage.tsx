import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'

import { PageContainer } from '../components/PageContainer.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { ADMIN_PATH } from '../models/auth.ts'
import { NotFoundPage } from './NotFoundPage.tsx'

/**
 * The admin panel. A user who is not an admin gets the not found page, as for any unknown URL; a visitor is sent to
 * the login page.
 */
export function AdminPage() {
  const { state } = useAuth()

  switch (state.status) {
    case 'loading':
      return null
    case 'anonymous':
      return <Navigate to={`/login?redirect=${ADMIN_PATH}`} replace />
    case 'authenticated':
      return state.user.role === 'admin' ? <AdminPanel /> : <NotFoundPage />
  }
}

function AdminPanel() {
  const { t } = useTranslation()

  return (
    <PageContainer>
      <section className="rounded-lg border bg-card p-6 text-card-foreground shadow-sm">
        <h1 className="mb-2 text-xl font-semibold">{t('admin.title')}</h1>
        <p className="text-card-muted-foreground">{t('admin.empty')}</p>
      </section>
    </PageContainer>
  )
}
