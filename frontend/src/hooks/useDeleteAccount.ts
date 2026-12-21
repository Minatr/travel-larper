import { useState } from 'react'
import { useNavigate } from 'react-router'

import type { ApiErrorCode } from '../models/error.ts'
import { deleteAccount } from '../services/account.ts'
import { useAuth } from './useAuth.ts'

/** Why a deletion of the account failed. */
export type DeleteAccountFailure = ApiErrorCode | 'unreachable'

/** State of the deletion form. */
export type DeleteAccountState =
  { kind: 'idle' } | { kind: 'submitting' } | { kind: 'failed'; reason: DeleteAccountFailure }

/** Deletes the account with its password, then goes back to the globe, logged out. */
export function useDeleteAccount() {
  const [state, setState] = useState<DeleteAccountState>({ kind: 'idle' })
  const { accountDeleted } = useAuth()
  const navigate = useNavigate()

  async function submit(password: string) {
    setState({ kind: 'submitting' })
    try {
      const result = await deleteAccount(password)
      if (!result.ok) {
        setState({ kind: 'failed', reason: result.code })
        return
      }
      // Globe first: logged out, the page of the account would send to the login page.
      void navigate('/', { replace: true })
      accountDeleted()
    } catch (error: unknown) {
      console.error('delete account failed', error)
      setState({ kind: 'failed', reason: 'unreachable' })
    }
  }

  return { state, submit }
}
