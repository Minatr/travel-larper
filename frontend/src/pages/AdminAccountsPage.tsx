import { useOutletContext } from 'react-router'

import { AccountManager } from '../components/AccountManager.tsx'
import type { AdminOutletContext } from '../models/admin.ts'

/** The accounts section of the admin panel: the ledger brings its own paper sheet, under its folder tabs. */
export function AdminAccountsPage() {
  const { ownId } = useOutletContext<AdminOutletContext>()

  return <AccountManager ownId={ownId} />
}
