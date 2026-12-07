import { useOutletContext, useSearchParams } from 'react-router'

import { AccountManager } from '../components/AccountManager.tsx'
import type { AccountStatus, AdminOutletContext } from '../models/admin.ts'

const STATUSES: AccountStatus[] = ['pending', 'active', 'suspended', 'refused']

/**
 * The accounts section of the admin panel: the ledger brings its own paper sheet, under its folder tabs. `?status=`
 * opens a tab, e.g. the accounts to approve from the overview.
 */
export function AdminAccountsPage() {
  const { ownId } = useOutletContext<AdminOutletContext>()
  const [searchParams] = useSearchParams()
  const asked = searchParams.get('status')
  const initialFilter = STATUSES.find((status) => status === asked) ?? null

  return <AccountManager ownId={ownId} initialFilter={initialFilter} />
}
