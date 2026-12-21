import type { TFunction } from 'i18next'
import { type SubmitEvent, useState } from 'react'
import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { type PasswordChangeFailure, type PasswordChangeState, useChangePassword } from '../hooks/useChangePassword.ts'
import { PAGE_OUTLINE_BUTTON } from '../lib/paperStyles.ts'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../models/auth.ts'
import { AuthError, AuthField } from './AuthForm.tsx'
import { Button } from './ui/button.tsx'

/**
 * Changes the password: a button first, then the form, with the current password and the new one typed twice. Once
 * changed, the form closes on a confirmation; the other sessions are logged out.
 */
export function PasswordSetting() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { state, submit, reset } = useChangePassword()

  if (!open) {
    return (
      <div>
        {state.kind === 'changed' && (
          <p role="status" className="mb-2.5 text-sm text-card-foreground">
            {t('profile.settings.password.changed')}
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            reset()
            setOpen(true)
          }}
          className={PAGE_OUTLINE_BUTTON}
        >
          <KeyRound aria-hidden className="size-4" />
          {t('profile.settings.password.title')}
        </button>
      </div>
    )
  }
  return (
    <PasswordForm
      state={state}
      onSubmit={async (current, next, confirmation) => {
        if (await submit(current, next, confirmation)) {
          setOpen(false)
        }
      }}
      onCancel={() => {
        reset()
        setOpen(false)
      }}
    />
  )
}

function PasswordForm({
  state,
  onSubmit,
  onCancel,
}: {
  state: PasswordChangeState
  onSubmit: (current: string, next: string, confirmation: string) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const reason = state.kind === 'failed' ? state.reason : null

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    void onSubmit(current, next, confirmation)
  }

  return (
    // noValidate: the browser's messages would ignore the app language.
    <form noValidate onSubmit={handleSubmit} aria-labelledby="password-title">
      <h3 id="password-title" className="tag-title mb-2 text-[0.9375rem] text-card-foreground">
        {t('profile.settings.password.title')}
      </h3>
      <AuthField
        id="password-current"
        next
        label={t('profile.settings.password.current')}
        type="password"
        autoComplete="current-password"
        required
        // Opened by a click meant to change it: the current password is what comes next.
        autoFocus
        invalid={reason === 'wrong_password'}
        value={current}
        onChange={setCurrent}
      />
      <AuthField
        id="password-new"
        next
        label={t('profile.settings.password.new')}
        type="password"
        autoComplete="new-password"
        required
        hint={t('profile.settings.password.hint', { min: PASSWORD_MIN_LENGTH })}
        invalid={reason === 'password_too_short' || reason === 'password_too_long'}
        value={next}
        onChange={setNext}
      />
      <AuthField
        id="password-confirmation"
        label={t('profile.settings.password.confirm')}
        type="password"
        autoComplete="new-password"
        required
        invalid={reason === 'password_mismatch'}
        value={confirmation}
        onChange={setConfirmation}
      />
      {reason !== null && <AuthError>{errorMessage(t, reason)}</AuthError>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={state.kind === 'submitting'} className="min-h-10 px-4 font-semibold">
          {state.kind === 'submitting'
            ? t('profile.settings.password.submitting')
            : t('profile.settings.password.submit')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="min-h-10 px-3 font-semibold text-card-foreground hover:bg-card-foreground/[0.06] hover:text-card-foreground"
        >
          {t('profile.settings.password.cancel')}
        </Button>
      </div>
    </form>
  )
}

function errorMessage(t: TFunction, reason: PasswordChangeFailure): string {
  switch (reason) {
    case 'wrong_password':
      return t('profile.settings.password.wrongPassword')
    case 'password_too_short':
      return t('register.errors.passwordTooShort', { min: PASSWORD_MIN_LENGTH })
    case 'password_too_long':
      return t('register.errors.passwordTooLong', { max: PASSWORD_MAX_LENGTH })
    case 'password_mismatch':
      return t('register.errors.passwordMismatch')
    case 'rate_limited':
      return t('register.errors.rateLimited')
    case 'unreachable':
      return t('register.errors.unreachable')
    default:
      return t('register.errors.generic')
  }
}
