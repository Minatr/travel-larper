import { useEffect, useState } from 'react'

import { statusAfter } from '../lib/accountActions.ts'
import type { AccountAction, AccountStatus, AdminAccount } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { type AccountChangeResult, changeAccountStatus, listAccounts } from '../services/admin.ts'
import { useAuth } from './useAuth.ts'

/** State of the account list. */
export type AccountsState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; accounts: AdminAccount[]; hasMore: boolean; page: number; loadingMore: boolean }

/** The errors that mean the admin routes closed: the two-factor verification expired or was reset. */
const VERIFICATION_ERRORS: ApiErrorCode[] = ['two_factor_required', 'two_factor_not_enrolled']

/**
 * The accounts of the admin panel: the list, its status filter, its next pages, and the actions on an account. When
 * the server says the two-factor verification expired, the panel goes back to the code screen.
 */
export function useAccounts() {
  const [filter, setFilter] = useState<AccountStatus | null>(null)
  const [state, setState] = useState<AccountsState>({ kind: 'loading' })
  // Bumped to load the list again, e.g. after a status that changed meanwhile.
  const [reloads, setReloads] = useState(0)
  const { expireAdminVerification } = useAuth()

  function closeOnExpiredVerification(code: ApiErrorCode) {
    if (VERIFICATION_ERRORS.includes(code)) {
      expireAdminVerification()
    }
  }

  useEffect(() => {
    let cancelled = false
    listAccounts(filter, 1)
      .then((result) => {
        if (cancelled) {
          return
        }
        if (!result.ok) {
          if (VERIFICATION_ERRORS.includes(result.code)) {
            expireAdminVerification()
          }
          setState({ kind: 'failed' })
          return
        }
        setState({
          kind: 'ready',
          accounts: result.page.accounts,
          hasMore: result.page.hasMore,
          page: 1,
          loadingMore: false,
        })
      })
      .catch((error: unknown) => {
        console.error('list accounts failed', error)
        if (!cancelled) {
          setState({ kind: 'failed' })
        }
      })
    return () => {
      cancelled = true
    }
  }, [filter, reloads, expireAdminVerification])

  function changeFilter(status: AccountStatus | null) {
    setState({ kind: 'loading' })
    setFilter(status)
  }

  function reload() {
    setState({ kind: 'loading' })
    setReloads((count) => count + 1)
  }

  async function loadMore() {
    if (state.kind !== 'ready') {
      return
    }
    setState({ ...state, loadingMore: true })
    try {
      const result = await listAccounts(filter, state.page + 1)
      if (!result.ok) {
        closeOnExpiredVerification(result.code)
        setState({ ...state, loadingMore: false })
        return
      }
      setState({
        kind: 'ready',
        accounts: [...state.accounts, ...result.page.accounts],
        hasMore: result.page.hasMore,
        page: state.page + 1,
        loadingMore: false,
      })
    } catch (error: unknown) {
      console.error('load more accounts failed', error)
      setState({ ...state, loadingMore: false })
    }
  }

  /** Applies an action; the account is updated in the list, or leaves it when it no longer matches the filter. */
  async function apply(account: AdminAccount, action: AccountAction, code?: string): Promise<AccountChangeResult> {
    const result = await changeAccountStatus(account.id, statusAfter(action), code)
    if (!result.ok) {
      closeOnExpiredVerification(result.code)
      if (result.code === 'invalid_status_transition') {
        reload()
      }
      return result
    }
    setState((current) => {
      if (current.kind !== 'ready') {
        return current
      }
      const accounts = current.accounts
        .map((item) => (item.id === result.account.id ? result.account : item))
        .filter((item) => filter === null || item.status === filter)
      return { ...current, accounts }
    })
    return result
  }

  return { filter, setFilter: changeFilter, state, loadMore, apply }
}
