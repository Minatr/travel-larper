import type { TFunction } from 'i18next'
import { type SubmitEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { CodeState, TwoFactorFailure } from '../hooks/useTwoFactor.ts'
import { Button } from './ui/button.tsx'
import { Input } from './ui/input.tsx'
import { Label } from './ui/label.tsx'

const CODE_LENGTH = 6

/**
 * The 6-digit code field of the two-factor screens, with the error of the last try. `autoFocus` puts the cursor in the
 * field at once, where the code is the only thing to do.
 */
export function TwoFactorCodeForm({
  state,
  submitLabel,
  onSubmit,
  autoFocus = false,
}: {
  state: CodeState
  submitLabel: string
  onSubmit: (code: string) => Promise<void>
  autoFocus?: boolean
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const submitting = state.kind === 'submitting'

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    void onSubmit(code)
  }

  return (
    // noValidate: the browser's messages would ignore the app language.
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="two-factor-code">{t('admin.twoFactor.code')}</Label>
        <Input
          id="two-factor-code"
          autoFocus={autoFocus}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          required
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
          className="h-11 border-card-foreground/25 bg-field text-center text-lg tracking-[0.5em] dark:bg-field"
        />
      </div>
      {state.kind === 'failed' && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(t, state.reason)}
        </p>
      )}
      <Button type="submit" disabled={submitting || code.length !== CODE_LENGTH} className="min-h-11">
        {submitLabel}
      </Button>
    </form>
  )
}

function errorMessage(t: TFunction, reason: TwoFactorFailure): string {
  switch (reason) {
    case 'invalid_two_factor_code':
      return t('admin.twoFactor.errors.invalidCode')
    case 'rate_limited':
      return t('admin.twoFactor.errors.rateLimited')
    case 'unreachable':
      return t('admin.twoFactor.errors.unreachable')
    // An action on an account (approve, unblock) another admin made first.
    case 'invalid_status_transition':
      return t('admin.accounts.errors.changed')
    default:
      return t('admin.twoFactor.errors.generic')
  }
}
