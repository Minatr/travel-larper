import { Mail } from 'lucide-react'
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate } from 'react-router'

import { AuthAlt, AuthSubmit, AuthTextButton } from '../components/AuthForm.tsx'
import { DeleteAccountForm } from '../components/DeleteAccountForm.tsx'
import { Stamp } from '../components/Stamp.tsx'
import { TagOverlay } from '../components/TagOverlay.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { useShownCountry } from '../hooks/useShownCountry.ts'
import { ACCOUNT_STATUS_LOOK } from '../lib/accountStatus.ts'
import { countryPath, linkStateOver } from '../lib/authLinkState.ts'
import { ACCOUNT_PATH, type InactiveAccountStatus } from '../models/auth.ts'

/**
 * Tells an account that is not active (pending, refused, suspended) why it cannot save anything: a tag over the globe
 * or a country page, stamped with its status, like the one shown after signing up. A pending account can erase its
 * sign-up from there. A visitor is sent to the login
 * page, an active account to the page behind: the country page, or the globe.
 */
export function AccountPage() {
  const { state } = useAuth()
  const over = useShownCountry()

  switch (state.status) {
    case 'loading':
      return null
    case 'anonymous':
      return <Navigate to={`/login?redirect=${ACCOUNT_PATH}`} state={linkStateOver(over)} replace />
    case 'authenticated':
      if (state.user.status === 'active') {
        return <Navigate to={over === null ? '/' : countryPath(over)} replace />
      }
      return <AccountStatusTag status={state.user.status} email={state.user.email} />
  }
}

function AccountStatusTag({ status, email }: { status: InactiveAccountStatus; email: string }) {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  const navigate = useNavigate()

  // Globe first: once logged out, this page would send the visitor to the login page.
  function logOut() {
    void navigate('/', { replace: true })
    void signOut()
  }

  return (
    <TagOverlay printed={t('account.printed')} title={t('account.title')}>
      <Stamp tone={ACCOUNT_STATUS_LOOK[status].tone}>{t(`account.${status}.stamp`)}</Stamp>
      <p className="mt-3.5 mb-2.5 text-[0.8125rem] text-card-muted-foreground">{t(`account.${status}.message`)}</p>
      <p className="mb-3.5 flex items-start gap-2 rounded-lg bg-card-foreground/6 p-2.5 text-[0.8125rem]">
        <Mail aria-hidden className="mt-0.5 size-4 shrink-0 text-card-muted-foreground" />
        {/* TODO(TL-83): send this email: the text already promises it. */}
        <span className="min-w-0 break-words">
          <Trans
            i18nKey={status === 'pending' ? 'account.pending.emailOnApproval' : 'account.signedInWith'}
            values={{ email }}
            components={{ b: <b /> }}
          />
        </span>
      </p>
      <AuthSubmit asChild>
        <Link to="/">{t('account.explore')}</Link>
      </AuthSubmit>
      <AuthAlt>
        {t('account.notYours')} <AuthTextButton onClick={logOut}>{t('account.logout')}</AuthTextButton>
      </AuthAlt>
      {status === 'pending' && <DeletePendingSignUp />}
    </TagOverlay>
  )
}

// A pending account may erase its sign-up; a refused or suspended one stays, so that the decision holds.
function DeletePendingSignUp() {
  const { t } = useTranslation()
  const [deleting, setDeleting] = useState(false)

  return deleting ? (
    <div className="mt-3.5">
      <DeleteAccountForm pending onCancel={() => setDeleting(false)} />
    </div>
  ) : (
    <AuthAlt>
      <AuthTextButton onClick={() => setDeleting(true)}>{t('deleteAccount.openPending')}</AuthTextButton>
    </AuthAlt>
  )
}
