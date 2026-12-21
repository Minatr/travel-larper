import type { TFunction } from 'i18next'
import { type SubmitEvent, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { type DeleteAccountFailure, useDeleteAccount } from '../hooks/useDeleteAccount.ts'
import { AuthError, AuthField } from './AuthForm.tsx'
import { Button } from './ui/button.tsx'

/**
 * Confirms the deletion of the account with its password. A pending account only deletes its sign-up, hence a
 * gentler warning.
 */
export function DeleteAccountForm({ pending = false, onCancel }: { pending?: boolean; onCancel: () => void }) {
  const { t } = useTranslation()
  const { state, submit } = useDeleteAccount()
  const [password, setPassword] = useState('')
  const reason = state.kind === 'failed' ? state.reason : null
  const formRef = useRef<HTMLFormElement>(null)

  // It opens at the bottom of a page that may scroll: its buttons come into view with it.
  useEffect(() => {
    formRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    void submit(password)
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={handleSubmit}
      aria-labelledby="delete-account-title"
      className="rounded-md p-3 ring-1 ring-destructive/40"
    >
      <h3 id="delete-account-title" className="tag-title text-[0.9375rem] text-destructive">
        {t('deleteAccount.title')}
      </h3>
      <p className="mt-1 mb-2.5 text-[0.8125rem] text-card-muted-foreground">
        {pending ? t('deleteAccount.warningPending') : t('deleteAccount.warning')}
      </p>
      <AuthField
        id="delete-account-password"
        label={t('deleteAccount.password')}
        type="password"
        autoComplete="current-password"
        required
        // The form appears on a click meant to delete: the password is what comes next.
        autoFocus
        invalid={reason === 'wrong_password'}
        value={password}
        onChange={setPassword}
      />
      {reason !== null && <AuthError>{errorMessage(t, reason)}</AuthError>}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="destructive"
          disabled={state.kind === 'submitting'}
          className="min-h-10 px-4 font-semibold"
        >
          {state.kind === 'submitting' ? t('deleteAccount.submitting') : t('deleteAccount.submit')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="min-h-10 px-3 font-semibold text-card-foreground hover:bg-card-foreground/[0.06] hover:text-card-foreground"
        >
          {t('deleteAccount.cancel')}
        </Button>
      </div>
    </form>
  )
}

function errorMessage(t: TFunction, reason: DeleteAccountFailure): string {
  switch (reason) {
    case 'wrong_password':
      return t('deleteAccount.errors.wrongPassword')
    case 'invalid_status_transition':
      return t('deleteAccount.errors.statusChanged')
    case 'rate_limited':
      return t('register.errors.rateLimited')
    case 'unreachable':
      return t('register.errors.unreachable')
    default:
      return t('register.errors.generic')
  }
}
