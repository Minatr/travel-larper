import { useEffect, useState } from 'react'

import { statusAfter } from '../lib/accountActions.ts'
import type { AccountAction, AccountCounts, AccountStatus, AdminAccount } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import {
  type AccountChangeResult,
  approveAccount,
  changeAccountStatus,
  listAccounts,
  unblockAccount,
} from '../services/admin.ts'
import { useAuth } from './useAuth.ts'

/**
 * State of the account list; the counts by status cover the whole list, whatever the filter and the search. `query`
 * tells which filter and search the accounts answer.
 */
export type AccountsState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | {
      kind: 'ready'
      query: string
      accounts: AdminAccount[]
      counts: AccountCounts
      nextCursor?: string
      loadingMore: boolean
    }

/** The errors that mean the admin routes closed: the two-factor verification expired or was reset. */
const VERIFICATION_ERRORS: ApiErrorCode[] = ['two_factor_required', 'two_factor_not_enrolled']

/** How long the search waits after the last key before asking the server: one request per word, not per letter. */
export const SEARCH_DELAY_MS = 300

/**
 * The accounts of the admin panel: the list, its status filter (`initialFilter` first, all by default), its search,
 * its next pages, and the actions on an account. When the server says the two-factor verification expired, the panel
 * goes back to the code screen.
 */
export function useAccounts(initialFilter: AccountStatus | null = null) {
  const [filter, setFilter] = useState<AccountStatus | null>(initialFilter)
  // What is typed, and what was last sent: the list follows the second, once the typing pauses.
  const [search, setSearch] = useState('')
  const [sentSearch, setSentSearch] = useState('')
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
    const timer = window.setTimeout(() => setSentSearch(search.trim()), SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [search])

  const query = queryKey(filter, sentSearch)

  useEffect(() => {
    let cancelled = false
    listAccounts(filter, sentSearch)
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
          query: queryKey(filter, sentSearch),
          accounts: result.page.accounts,
          counts: result.page.counts,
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
  }, [filter, sentSearch, reloads, expireAdminVerification])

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
      const result = await listAccounts(filter, sentSearch, cursor)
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
          counts: result.page.counts,
          nextCursor: result.page.nextCursor,
          loadingMore: false,
        }
      })
    } catch (error: unknown) {
      console.error('load more accounts failed', error)
      updateList((list) => ({ ...list, loadingMore: false }))
    }
  }

  /**
   * Applies an action; the account is updated in the list, or leaves it when it no longer matches the filter, and the
   * counts follow.
   */
  async function apply(account: AdminAccount, action: AccountAction, code?: string): Promise<AccountChangeResult> {
    const result =
      action === 'approve'
        ? await approveAccount(account.id, code ?? '')
        : action === 'unblock'
          ? await unblockAccount(account.id, code ?? '')
          : await changeAccountStatus(account.id, statusAfter(action))
    if (!result.ok) {
      closeOnExpiredVerification(result.code)
      if (result.code === 'invalid_status_transition') {
        reload()
      }
      return result
    }
    const changed = result.account
    updateList((list) => {
      const accounts = list.accounts
        .map((item) => (item.id === changed.id ? changed : item))
        .filter((item) => filter === null || item.status === filter)
        .sort(compareAccounts)
      return { ...list, accounts, counts: movedCount(list.counts, account.status, changed.status) }
    })
    return result
  }

  // The previous list stays while the next one loads, faded: no blank, no jump of the tabs and buttons.
  const updating = state.kind === 'ready' && state.query !== query

  return { filter, setFilter, search, setSearch, state, updating, loadMore, apply }
}

function queryKey(filter: AccountStatus | null, search: string): string {
  return JSON.stringify([filter, search])
}

// The server's order: grouped by status, the newest first in each group. An account whose status changed moves to its
// new group, as it would after a reload.
const STATUS_RANK: Record<AccountStatus, number> = { pending: 0, active: 1, suspended: 2, refused: 3 }

function compareAccounts(first: AdminAccount, second: AdminAccount): number {
  return (
    STATUS_RANK[first.status] - STATUS_RANK[second.status] ||
    second.createdAt.localeCompare(first.createdAt) ||
    second.id.localeCompare(first.id)
  )
}

// One account less in its former status, one more in the new one.
function movedCount(counts: AccountCounts, from: AccountStatus, to: AccountStatus): AccountCounts {
  return { ...counts, [from]: counts[from] - 1, [to]: counts[to] + 1 }
}
