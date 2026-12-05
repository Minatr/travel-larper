import type { AccountAction, AccountStatusChange, AdminAccount } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'

/**
 * The actions the admin panel offers on an account, following the server rules: none on one's own account, only
 * unblocking on an admin account. The server checks them again.
 */
export function availableActions(account: AdminAccount, ownId: string): AccountAction[] {
  if (account.id === ownId) {
    return []
  }
  const blocked = account.status === 'suspended' || account.status === 'refused'
  if (account.role === 'admin') {
    return blocked ? ['unblock'] : []
  }
  switch (account.status) {
    case 'pending':
      return ['approve', 'refuse']
    case 'active':
      return ['suspend']
    case 'suspended':
    case 'refused':
      return ['unblock']
  }
}

/** The status an action gives the account; unblocking has its own route. */
export function statusAfter(action: Exclude<AccountAction, 'unblock'>): AccountStatusChange {
  switch (action) {
    case 'approve':
      return 'active'
    case 'refuse':
      return 'refused'
    case 'suspend':
      return 'suspended'
  }
}

/** The text key telling why an action on an account failed. */
export function actionErrorKey(reason: ApiErrorCode | 'unreachable') {
  switch (reason) {
    case 'invalid_status_transition':
      return 'admin.accounts.errors.changed'
    case 'unreachable':
      return 'admin.twoFactor.errors.unreachable'
    default:
      return 'admin.twoFactor.errors.generic'
  }
}
