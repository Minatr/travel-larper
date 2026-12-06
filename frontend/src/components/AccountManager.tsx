import { Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { type AccountsState, useAccounts } from '../hooks/useAccounts.ts'
import { actionErrorKey, availableActions } from '../lib/accountActions.ts'
import { cn } from '../lib/utils.ts'
import {
  ACCOUNT_SEARCH_MAX_LENGTH,
  type AccountAction,
  type AccountCounts,
  type AccountStatus,
  type AdminAccount,
} from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { AccountActionDialog, type PendingAction } from './AccountActionDialog.tsx'
import { Button } from './ui/button.tsx'

const TABS: (AccountStatus | null)[] = [null, 'pending', 'active', 'suspended', 'refused']

// Printed on the paper like a rubber stamp: the ink only for the pending ones, which wait for the admin.
const STAMP_COLORS: Record<AccountStatus, string> = {
  pending: 'text-ink',
  active: 'text-card-foreground',
  suspended: 'text-destructive',
  refused: 'text-card-muted-foreground',
}

/**
 * The accounts of the admin panel, as a ledger: folder tabs by status with their counts, the search, one row per
 * account with its actions, and the next pages. The search is at the top of the sheet on a phone; on a computer the
 * same field is lifted to the end of the tabs' row.
 */
export function AccountManager({ ownId }: { ownId: string }) {
  const { t } = useTranslation()
  const { filter, setFilter, search, setSearch, state, loadMore, apply } = useAccounts()
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [approveError, setApproveError] = useState<ApiErrorCode | 'unreachable' | null>(null)

  // Approving gives access and is easy to undo by suspending: no confirmation.
  async function act(account: AdminAccount, action: AccountAction) {
    if (action !== 'approve') {
      setPending({ account, action })
      return
    }
    setApproveError(null)
    try {
      const result = await apply(account, action)
      setApproveError(result.ok ? null : result.code)
    } catch (error: unknown) {
      console.error('approve account failed', error)
      setApproveError('unreachable')
    }
  }

  return (
    <div>
      <StatusTabs filter={filter} counts={state.kind === 'ready' ? state.counts : null} onSelect={setFilter} />
      <div className="relative rounded-xl bg-card px-3 pb-3 text-card-foreground shadow-[0_18px_40px_rgb(0_0_0/0.5)] sm:px-5">
        <label className="flex min-h-11 translate-y-3 items-center gap-2 rounded-[10px] bg-field px-3 ring-1 ring-card-foreground/20 focus-within:ring-2 focus-within:ring-ring sm:absolute sm:right-0 sm:bottom-[calc(100%+0.375rem)] sm:w-64 sm:translate-y-0">
          <Search aria-hidden className="size-4 shrink-0 text-card-muted-foreground" />
          <input
            type="search"
            value={search}
            maxLength={ACCOUNT_SEARCH_MAX_LENGTH}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('admin.accounts.searchPlaceholder')}
            aria-label={t('admin.accounts.searchLabel')}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-card-muted-foreground sm:text-sm"
          />
        </label>
        <div className="pt-3 sm:pt-0">
          {approveError && (
            <p role="alert" className="pt-3 text-sm text-destructive">
              {t(actionErrorKey(approveError))}
            </p>
          )}
          <Ledger state={state} filter={filter} searching={search.trim() !== ''} ownId={ownId} onAction={act} />
          {state.kind === 'ready' && state.nextCursor && (
            <Button
              type="button"
              variant="link"
              disabled={state.loadingMore}
              onClick={() => void loadMore()}
              className="mt-2 min-h-11 w-full"
            >
              {t('admin.accounts.loadMore')}
            </Button>
          )}
        </div>
      </div>
      <AccountActionDialog pending={pending} onClose={() => setPending(null)} apply={apply} />
    </div>
  )
}

// Paper folder tabs: the chosen one has the sheet's color; "to approve" turns black (action) while accounts wait. On a
// phone they keep to one row that scrolls, fading at the edge.
function StatusTabs({
  filter,
  counts,
  onSelect,
}: {
  filter: AccountStatus | null
  counts: AccountCounts | null
  onSelect: (status: AccountStatus | null) => void
}) {
  const { t } = useTranslation()

  return (
    <div
      role="tablist"
      aria-label={t('admin.accounts.filterLabel')}
      className="scrollbar-hidden flex items-end gap-1 overflow-x-auto pl-2 mask-r-from-85% sm:pr-72 sm:pl-4.5 sm:mask-none"
    >
      {TABS.map((status) => {
        const selected = filter === status
        const count = counts === null ? null : status === null ? total(counts) : counts[status]
        const waiting = status === 'pending' && count !== null && count > 0 && !selected
        return (
          <button
            key={status ?? 'all'}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(status)}
            className={cn(
              'flex min-h-11 shrink-0 items-center gap-2 rounded-t-[10px] px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
              selected ? 'bg-card text-card-foreground' : 'bg-card/70 text-card-muted-foreground hover:bg-card/85',
              waiting && 'bg-primary text-primary-foreground hover:bg-primary/90',
            )}
          >
            {t(`admin.accounts.filters.${status ?? 'all'}`)}
            {count !== null && (
              // The space keeps "Active 6" apart for screen readers; the gap draws it.
              <>
                {' '}
                <span
                  className={cn(
                    'min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums',
                    waiting ? 'bg-primary-foreground text-primary' : 'bg-card-foreground/10',
                  )}
                >
                  {count}
                </span>
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}

function total(counts: AccountCounts): number {
  return counts.pending + counts.active + counts.suspended + counts.refused
}

function Ledger({
  state,
  filter,
  searching,
  ownId,
  onAction,
}: {
  state: AccountsState
  filter: AccountStatus | null
  searching: boolean
  ownId: string
  onAction: (account: AdminAccount, action: AccountAction) => Promise<void>
}) {
  const { t } = useTranslation()

  switch (state.kind) {
    case 'loading':
      return <p className="py-8 text-center text-card-muted-foreground">{t('admin.accounts.loading')}</p>
    case 'failed':
      return (
        <p role="alert" className="py-8 text-center text-sm text-destructive">
          {t('admin.accounts.errors.loadFailed')}
        </p>
      )
    case 'ready':
      if (state.accounts.length === 0) {
        return <EmptyLedger filter={filter} searching={searching} />
      }
      return (
        <>
          <div className="hidden min-h-10 grid-cols-[minmax(0,2.2fr)_9rem_8rem_minmax(12rem,auto)] items-center gap-4 border-b-[1.5px] border-card-foreground/20 text-[0.625rem] font-semibold tracking-[0.18em] text-ink uppercase sm:grid">
            <span>{t('admin.accounts.columns.traveller')}</span>
            <span>{t('admin.accounts.columns.signedUp')}</span>
            <span>{t('admin.accounts.columns.status')}</span>
          </div>
          <ul>
            {state.accounts.map((account) => (
              <LedgerRow
                key={account.id}
                account={account}
                actions={availableActions(account, ownId)}
                own={account.id === ownId}
                onAction={(action) => void onAction(account, action)}
              />
            ))}
          </ul>
          <p className="pt-3 text-right text-xs text-card-muted-foreground">{t('admin.accounts.order')}</p>
        </>
      )
  }
}

function EmptyLedger({ filter, searching }: { filter: AccountStatus | null; searching: boolean }) {
  const { t } = useTranslation()

  if (searching) {
    return (
      <div className="py-8 text-center text-card-muted-foreground">
        <p className="font-semibold text-card-foreground">{t('admin.accounts.noMatch')}</p>
        <p className="text-sm">{t('admin.accounts.noMatchHint')}</p>
      </div>
    )
  }
  return (
    <p className="py-8 text-center font-semibold">
      {filter === 'pending' ? t('admin.accounts.nothingToApprove') : t('admin.accounts.empty')}
    </p>
  )
}

function LedgerRow({
  account,
  actions,
  own,
  onAction,
}: {
  account: AdminAccount
  actions: AccountAction[]
  own: boolean
  onAction: (action: AccountAction) => void
}) {
  const { t, i18n } = useTranslation()
  const signedUp = new Date(account.createdAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
  const initial = Array.from(account.displayName || account.email)[0]?.toUpperCase()

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 border-b border-card-foreground/8 py-3 [grid-template-areas:'who_stamp'_'date_date'_'acts_acts'] sm:min-h-16 sm:grid-cols-[minmax(0,2.2fr)_9rem_8rem_minmax(12rem,auto)] sm:gap-4 sm:py-2 sm:[grid-template-areas:'who_date_stamp_acts']">
      <div className="flex min-w-0 items-center gap-3 [grid-area:who]">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-primary font-bold text-primary-foreground"
        >
          {initial}
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 font-semibold">
            {account.displayName}
            {account.role === 'admin' && (
              <span className="rounded-sm border border-card-foreground/30 px-1.5 text-xs font-semibold uppercase">
                {t('admin.accounts.adminBadge')}
              </span>
            )}
            {own && <span className="text-xs font-normal text-card-muted-foreground">{t('admin.accounts.you')}</span>}
          </p>
          <p className="truncate text-sm text-card-muted-foreground">{account.email}</p>
        </div>
      </div>
      <p className="pl-12 text-sm text-card-muted-foreground [grid-area:date] sm:pl-0">
        {t('admin.accounts.signedUp', { date: signedUp })}
      </p>
      <span className="[grid-area:stamp]">
        <span
          className={cn(
            'tag-title inline-block -rotate-3 rounded-[5px] border-2 border-current px-1.5 text-[0.6875rem] leading-snug tracking-[0.06em] whitespace-nowrap',
            STAMP_COLORS[account.status],
          )}
        >
          {t(`admin.accounts.statuses.${account.status}`)}
        </span>
      </span>
      {actions.length > 0 && (
        <div className="flex gap-1.5 pl-12 [grid-area:acts] sm:justify-end sm:pl-0">
          {actions.map((action) => (
            <Button
              key={action}
              type="button"
              size="sm"
              variant={action === 'approve' || action === 'unblock' ? 'default' : 'link'}
              onClick={() => onAction(action)}
              className="min-h-10"
            >
              {t(`admin.accounts.actions.${action}`)}
            </Button>
          ))}
        </div>
      )}
    </li>
  )
}
