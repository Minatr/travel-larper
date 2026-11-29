import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate } from 'react-router'

import { PageContainer } from '../components/PageContainer.tsx'
import { Button } from '../components/ui/button.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { ACCOUNT_PATH, type InactiveAccountStatus } from '../models/auth.ts'

/**
 * Tells an account that is not active (pending, refused, suspended) why it cannot use the app. A visitor is sent to the
 * login page, an active account to the home page.
 */
export function AccountPage() {
  const { state } = useAuth()

  switch (state.status) {
    case 'loading':
      return null
    case 'anonymous':
      return <Navigate to={`/login?redirect=${ACCOUNT_PATH}`} replace />
    case 'authenticated':
      if (state.user.status === 'active') {
        return <Navigate to="/" replace />
      }
      return <AccountStatusCard status={state.user.status} />
  }
}

function AccountStatusCard({ status }: { status: InactiveAccountStatus }) {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  const navigate = useNavigate()

  // Home first: once logged out, this page would send the visitor to the login page.
  function logOut() {
    void navigate('/', { replace: true })
    void signOut()
  }

  return (
    <PageContainer>
      <section
        aria-labelledby="account-title"
        className="mx-auto max-w-sm rounded-lg border bg-card p-6 text-card-foreground shadow-sm"
      >
        <h1 id="account-title" className="mb-2 text-xl font-semibold">
          {t(`account.${status}.title`)}
        </h1>
        <p className="mb-6 text-card-muted-foreground">{t(`account.${status}.message`)}</p>
        <div className="flex flex-col gap-2">
          <Button asChild className="min-h-11">
            <Link to="/">{t('account.explore')}</Link>
          </Button>
          <Button type="button" variant="link" onClick={logOut} className="min-h-11">
            {t('account.logout')}
          </Button>
        </div>
      </section>
    </PageContainer>
  )
}
