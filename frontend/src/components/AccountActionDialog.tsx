import type { TFunction } from 'i18next'
import { AlertDialog } from 'radix-ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { CodeState } from '../hooks/useTwoFactor.ts'
import type { AccountAction, AdminAccount } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import type { AccountChangeResult } from '../services/admin.ts'
import { TwoFactorCodeForm } from './TwoFactorCodeForm.tsx'
import { Button } from './ui/button.tsx'

/** An action waiting for the admin's confirmation. */
export type PendingAction = { account: AdminAccount; action: 'refuse' | 'suspend' | 'unblock' }

/**
 * Asks the admin to confirm refusing or suspending an account, or for a two-factor code to unblock it. Closes once
 * the action succeeded; otherwise tells why.
 */
export function AccountActionDialog({
  pending,
  onClose,
  apply,
}: {
  pending: PendingAction | null
  onClose: () => void
  apply: (account: AdminAccount, action: AccountAction, code?: string) => Promise<AccountChangeResult>
}) {
  const { t } = useTranslation()
  const [state, setState] = useState<CodeState>({ kind: 'idle' })

  async function confirm(code?: string) {
    if (!pending) {
      return
    }
    setState({ kind: 'submitting' })
    try {
      const result = await apply(pending.account, pending.action, code)
      if (result.ok) {
        close()
        return
      }
      setState({ kind: 'failed', reason: result.code })
    } catch (error: unknown) {
      console.error('account action failed', error)
      setState({ kind: 'failed', reason: 'unreachable' })
    }
  }

  function close() {
    setState({ kind: 'idle' })
    onClose()
  }

  const email = pending?.account.email ?? ''
  const action = pending?.action ?? 'refuse'

  return (
    <AlertDialog.Root open={pending !== null} onOpenChange={(open) => !open && close()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-1/2 rounded-lg bg-card p-6 text-card-foreground shadow-xl focus-visible:outline-none">
          <AlertDialog.Title className="mb-2 text-lg font-semibold break-words">
            {t(`admin.accounts.dialogs.${action}.title`, { email })}
          </AlertDialog.Title>
          <AlertDialog.Description className="mb-4 text-sm text-card-muted-foreground">
            {t(`admin.accounts.dialogs.${action}.message`)}
          </AlertDialog.Description>
          {action === 'unblock' ? (
            <TwoFactorCodeForm state={state} submitLabel={t('admin.accounts.actions.unblock')} onSubmit={confirm} />
          ) : (
            <>
              {state.kind === 'failed' && (
                <p role="alert" className="mb-4 text-sm text-destructive">
                  {errorMessage(t, state.reason)}
                </p>
              )}
              <Button
                type="button"
                disabled={state.kind === 'submitting'}
                onClick={() => void confirm()}
                className="min-h-11 w-full"
              >
                {t(`admin.accounts.actions.${action}`)}
              </Button>
            </>
          )}
          <AlertDialog.Cancel asChild>
            <Button type="button" variant="link" className="mt-2 min-h-11 w-full">
              {t('admin.accounts.cancel')}
            </Button>
          </AlertDialog.Cancel>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

function errorMessage(t: TFunction, reason: ApiErrorCode | 'unreachable'): string {
  switch (reason) {
    case 'invalid_status_transition':
      return t('admin.accounts.errors.changed')
    case 'unreachable':
      return t('admin.twoFactor.errors.unreachable')
    default:
      return t('admin.twoFactor.errors.generic')
  }
}
