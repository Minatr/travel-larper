import { useEffect, useState } from 'react'

import { statusAfter } from '../lib/accountActions.ts'
import type { AccountAction, AccountStatus, AdminAccount } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { type AccountChangeResult, changeAccountStatus, listAccounts, unblockAccount } from '../services/admin.ts'
import { useAuth } from './useAuth.ts'

/** State of the account list. */
export type AccountsState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; accounts: AdminAccount[]; nextCursor?: string; loadingMore: boolean }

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
    listAccounts(filter)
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
          nextCursor: result.page.nextCursor,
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

  // Functional updates: an action applied while the next page loads must not be overwritten by its answer.
  function updateList(change: (list: Extract<AccountsState, { kind: 'ready' }>) => AccountsState) {
    setState((current) => (current.kind === 'ready' ? change(current) : current))
  }

  async function loadMore() {
    if (state.kind !== 'ready' || !state.nextCursor) {
      return
    }
    const cursor = state.nextCursor
    updateList((list) => ({ ...list, loadingMore: true }))
    try {
      const result = await listAccounts(filter, cursor)
      if (!result.ok) {
        closeOnExpiredVerification(result.code)
        updateList((list) => ({ ...list, loadingMore: false }))
        return
      }
      // An account approved since the previous page moved after the cursor: it comes again, already listed.
      updateList((list) => {
        const listed = new Set(list.accounts.map((item) => item.id))
        const added = result.page.accounts.filter((item) => !listed.has(item.id))
        return {
          ...list,
          accounts: [...list.accounts, ...added],
          nextCursor: result.page.nextCursor,
          loadingMore: false,
        }
      })
    } catch (error: unknown) {
      console.error('load more accounts failed', error)
      updateList((list) => ({ ...list, loadingMore: false }))
    }
  }

  /** Applies an action; the account is updated in the list, or leaves it when it no longer matches the filter. */
  async function apply(account: AdminAccount, action: AccountAction, code?: string): Promise<AccountChangeResult> {
    const result =
      action === 'unblock'
        ? await unblockAccount(account.id, code ?? '')
        : await changeAccountStatus(account.id, statusAfter(action))
    if (!result.ok) {
      closeOnExpiredVerification(result.code)
      if (result.code === 'invalid_status_transition') {
        reload()
      }
      return result
    }
    updateList((list) => {
      const accounts = list.accounts
        .map((item) => (item.id === result.account.id ? result.account : item))
        .filter((item) => filter === null || item.status === filter)
      return { ...list, accounts }
    })
    return result
  }

  return { filter, setFilter: changeFilter, state, loadMore, apply }
}
