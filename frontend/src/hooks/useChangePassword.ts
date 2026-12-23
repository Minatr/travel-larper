import { useState } from 'react'

import { checkNewPassword, type NewPasswordProblem } from '../lib/newPassword.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { changePassword } from '../services/account.ts'

/** Why a change of the password failed: an API error, or one caught before calling it. */
export type PasswordChangeFailure = ApiErrorCode | 'unreachable' | NewPasswordProblem

/** State of the password form. */
export type PasswordChangeState =
  { kind: 'idle' } | { kind: 'submitting' } | { kind: 'changed' } | { kind: 'failed'; reason: PasswordChangeFailure }

/**
 * Replaces the password, checking the new one (length, confirmation) before calling the API. `submit` tells whether it
 * changed, so the form can empty its fields.
 */
export function useChangePassword() {
  const [state, setState] = useState<PasswordChangeState>({ kind: 'idle' })

  async function submit(currentPassword: string, newPassword: string, confirmation: string): Promise<boolean> {
    const problem = checkNewPassword(newPassword, confirmation)
    if (problem !== null) {
      setState({ kind: 'failed', reason: problem })
      return false
    }
    setState({ kind: 'submitting' })
    try {
      const result = await changePassword(currentPassword, newPassword)
      setState(result.ok ? { kind: 'changed' } : { kind: 'failed', reason: result.code })
      return result.ok
    } catch (error: unknown) {
      console.error('change password failed', error)
      setState({ kind: 'failed', reason: 'unreachable' })
      return false
    }
  }

  /** Forgets the last outcome, when the form is closed. */
  function reset() {
    setState({ kind: 'idle' })
  }

  return { state, submit, reset }
}
