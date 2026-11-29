import { useEffect, useState } from 'react'

import type { TwoFactorEnrollment } from '../models/auth.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { fetchCurrentUser, startTwoFactorEnrollment, type TwoFactorCodeResult } from '../services/auth.ts'
import { useAuth } from './useAuth.ts'

/** Why a two-factor step failed. */
export type TwoFactorFailure = ApiErrorCode | 'unreachable'

/** State of the enrollment: not started, starting, the secret to scan, or failed. */
export type EnrollmentState =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'ready'; enrollment: TwoFactorEnrollment }
  | { kind: 'failed'; reason: TwoFactorFailure }

/** State of a code form. */
export type CodeState = { kind: 'idle' } | { kind: 'submitting' } | { kind: 'failed'; reason: TwoFactorFailure }

/**
 * Starts the enrollment on demand, never on mount: React runs the effects twice in development, and a second
 * enrollment would replace the secret already shown.
 */
export function useTwoFactorEnrollment() {
  const [state, setState] = useState<EnrollmentState>({ kind: 'idle' })

  async function start() {
    setState({ kind: 'starting' })
    try {
      const result = await startTwoFactorEnrollment()
      setState(result.ok ? { kind: 'ready', enrollment: result.enrollment } : { kind: 'failed', reason: result.code })
    } catch (error: unknown) {
      console.error('start two-factor enrollment failed', error)
      setState({ kind: 'failed', reason: 'unreachable' })
    }
  }

  return { state, start }
}

/**
 * Sends a code with `send` (enrollment confirmation or verification); once accepted, the session is verified and the
 * admin panel opens.
 */
export function useTwoFactorCode(send: (code: string) => Promise<TwoFactorCodeResult>) {
  const [state, setState] = useState<CodeState>({ kind: 'idle' })
  const { state: auth, signedIn } = useAuth()

  async function submit(code: string) {
    setState({ kind: 'submitting' })
    try {
      const result = await send(code)
      if (!result.ok) {
        setState({ kind: 'failed', reason: result.code })
        return
      }
      setState({ kind: 'idle' })
      if (auth.status === 'authenticated') {
        signedIn({ ...auth.user, twoFactor: 'verified' })
      }
    } catch (error: unknown) {
      console.error('two-factor code failed', error)
      setState({ kind: 'failed', reason: 'unreachable' })
    }
  }

  return { state, submit }
}

/**
 * Reloads the current user when the admin panel opens: its verification only lasts a few minutes, so the state loaded
 * with the app may be outdated.
 */
export function useRefreshedCurrentUser() {
  const { signedIn } = useAuth()

  useEffect(() => {
    let cancelled = false
    fetchCurrentUser()
      .then((user) => {
        if (!cancelled && user) {
          signedIn(user)
        }
      })
      .catch((error: unknown) => {
        console.error('refresh current user failed', error)
      })
    return () => {
      cancelled = true
    }
  }, [signedIn])
}
