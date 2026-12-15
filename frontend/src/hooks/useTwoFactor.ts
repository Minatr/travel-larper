import { useEffect, useState } from 'react'

import type { ApiErrorCode } from '../models/error.ts'
import { fetchCurrentUser, verifyTwoFactorCode } from '../services/auth.ts'
import { useAuth } from './useAuth.ts'

/** Why a two-factor step failed. */
export type TwoFactorFailure = ApiErrorCode | 'unreachable'

/** State of a code form. */
export type CodeState = { kind: 'idle' } | { kind: 'submitting' } | { kind: 'failed'; reason: TwoFactorFailure }

/** Sends a two-factor code; once accepted, the session is verified and the admin panel opens. */
export function useTwoFactorCode() {
  const [state, setState] = useState<CodeState>({ kind: 'idle' })
  const { state: auth, refreshed } = useAuth()

  async function submit(code: string) {
    setState({ kind: 'submitting' })
    try {
      const result = await verifyTwoFactorCode(code)
      if (!result.ok) {
        setState({ kind: 'failed', reason: result.code })
        return
      }
      setState({ kind: 'idle' })
      if (auth.status === 'authenticated') {
        refreshed({ ...auth.user, twoFactor: 'verified' })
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
  const { refreshed } = useAuth()

  useEffect(() => {
    let cancelled = false
    fetchCurrentUser()
      .then((user) => {
        if (!cancelled && user) {
          refreshed(user)
        }
      })
      .catch((error: unknown) => {
        console.error('refresh current user failed', error)
      })
    return () => {
      cancelled = true
    }
  }, [refreshed])
}
