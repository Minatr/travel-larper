import { useEffect, useEffectEvent, useState } from 'react'

import type { ApiErrorCode } from '../models/error.ts'
import type { AdminResult } from '../services/apiUsage.ts'
import { useAuth } from './useAuth.ts'

/** State of a read of the admin panel; `key` tells which request the data answers. */
export type AdminDataState<T> =
  { kind: 'loading' } | { kind: 'failed'; code: ApiErrorCode | 'unreachable' } | { kind: 'ready'; key: string; data: T }

/** The errors that mean the admin routes closed: the two-factor verification expired or was reset. */
const VERIFICATION_ERRORS: ApiErrorCode[] = ['two_factor_required', 'two_factor_not_enrolled']

/**
 * Reads data of the admin panel with `load`, again whenever `key` changes (a period, a service). The previous data
 * stays while the next loads (`updating`), so that nothing blinks; when the server says the two-factor verification
 * expired, the panel goes back to the code screen.
 */
export function useAdminData<T>(key: string, load: (signal: AbortSignal) => Promise<AdminResult<T>>) {
  const [state, setState] = useState<AdminDataState<T>>({ kind: 'loading' })
  const { expireAdminVerification } = useAuth()
  const run = useEffectEvent((signal: AbortSignal) => load(signal))

  useEffect(() => {
    const controller = new AbortController()
    run(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return
        }
        if (result.ok) {
          setState({ kind: 'ready', key, data: result.data })
          return
        }
        if (VERIFICATION_ERRORS.includes(result.code)) {
          expireAdminVerification()
        }
        setState({ kind: 'failed', code: result.code })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error('admin data failed to load', error)
          setState({ kind: 'failed', code: 'unreachable' })
        }
      })
    return () => controller.abort()
  }, [key, expireAdminVerification])

  return { state, updating: state.kind === 'ready' && state.key !== key }
}
