import { useOutletContext } from 'react-router'

import { AccountManager } from '../components/AccountManager.tsx'
import type { AdminOutletContext } from '../models/admin.ts'

/** The accounts section of the admin panel. */
export function AdminAccountsPage() {
  const { ownId } = useOutletContext<AdminOutletContext>()

  return (
    <section className="rounded-xl bg-card p-5 text-card-foreground shadow-[0_18px_40px_rgb(0_0_0/0.5)] sm:p-6">
      <AccountManager ownId={ownId} />
    </section>
  )
}
