import type { AccountAction, AccountStatusChange, AdminAccount } from '../models/admin.ts'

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

/** The status an action gives the account. */
export function statusAfter(action: AccountAction): AccountStatusChange {
  switch (action) {
    case 'approve':
    case 'unblock':
      return 'active'
    case 'refuse':
      return 'refused'
    case 'suspend':
      return 'suspended'
  }
}
