import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAccounts } from '../hooks/useAccounts.ts'
import { actionErrorKey, availableActions } from '../lib/accountActions.ts'
import { cn } from '../lib/utils.ts'
import type { AccountAction, AccountStatus, AdminAccount } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { AccountActionDialog, type PendingAction } from './AccountActionDialog.tsx'
import { Button } from './ui/button.tsx'

const FILTERS: (AccountStatus | null)[] = [null, 'pending', 'active', 'suspended', 'refused']

/** The accounts of the admin panel: filters by status, one card per account with its actions, and the next pages. */
export function AccountManager({ ownId }: { ownId: string }) {
  const { t } = useTranslation()
  const { filter, setFilter, state, loadMore, apply } = useAccounts()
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
    <>
      <div role="group" aria-label={t('admin.accounts.filterLabel')} className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((status) => (
          <button
            key={status ?? 'all'}
            type="button"
            aria-pressed={filter === status}
            onClick={() => setFilter(status)}
            className={cn(
              'min-h-9 rounded-full border border-card-foreground/30 px-3 text-sm font-medium',
              filter === status && 'border-selection bg-selection text-selection-foreground',
            )}
          >
            {t(`admin.accounts.filters.${status ?? 'all'}`)}
          </button>
        ))}
      </div>
      {approveError && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {t(actionErrorKey(approveError))}
        </p>
      )}
      {state.kind === 'loading' && <p className="text-card-muted-foreground">{t('admin.accounts.loading')}</p>}
      {state.kind === 'failed' && (
        <p role="alert" className="text-sm text-destructive">
          {t('admin.accounts.errors.loadFailed')}
        </p>
      )}
      {state.kind === 'ready' && (
        <>
          {state.accounts.length === 0 ? (
            <p className="text-card-muted-foreground">{t('admin.accounts.empty')}</p>
          ) : (
            <ul className="divide-y divide-card-foreground/15">
              {state.accounts.map((account) => (
                <AccountCard
                  key={account.id}
                  account={account}
                  actions={availableActions(account, ownId)}
                  own={account.id === ownId}
                  onAction={(action) => void act(account, action)}
                />
              ))}
            </ul>
          )}
          {state.nextCursor && (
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
        </>
      )}
      <AccountActionDialog pending={pending} onClose={() => setPending(null)} apply={apply} />
    </>
  )
}

function AccountCard({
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
  const signedUp = new Date(account.createdAt).toLocaleDateString(i18n.language)

  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium break-all">{account.email}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-card-muted-foreground">
          <span>{t('admin.accounts.signedUp', { date: signedUp })}</span>
          <span aria-hidden>·</span>
          <span>{t(`admin.accounts.statuses.${account.status}`)}</span>
          {account.role === 'admin' && (
            <span className="rounded-sm border border-card-foreground/30 px-1.5 text-xs font-semibold uppercase">
              {t('admin.accounts.adminBadge')}
            </span>
          )}
          {own && <span className="text-xs">{t('admin.accounts.you')}</span>}
        </p>
      </div>
      {actions.length > 0 && (
        <div className="flex shrink-0 gap-2">
          {actions.map((action) => (
            <Button
              key={action}
              type="button"
              size="sm"
              variant={action === 'approve' || action === 'unblock' ? 'default' : 'link'}
              onClick={() => onAction(action)}
              className="min-h-9"
            >
              {t(`admin.accounts.actions.${action}`)}
            </Button>
          ))}
        </div>
      )}
    </li>
  )
}
