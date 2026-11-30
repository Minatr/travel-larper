import type { AccountStatus, AccountStatusChange, AdminAccount, AdminAccountPage } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { readErrorCode } from './apiError.ts'

const ACCOUNTS_URL = '/api/admin/users'

/** Outcome of a page of accounts. */
export type AccountPageResult = { ok: true; page: AdminAccountPage } | { ok: false; code: ApiErrorCode }

/** Outcome of a status change. */
export type AccountChangeResult = { ok: true; account: AdminAccount } | { ok: false; code: ApiErrorCode }

/** Calls GET /api/admin/users; throws only if the API is unreachable. */
export async function listAccounts(status: AccountStatus | null, page: number): Promise<AccountPageResult> {
  const query = new URLSearchParams({ page: String(page) })
  if (status) {
    query.set('status', status)
  }
  const response = await fetch(`${ACCOUNTS_URL}?${query.toString()}`)
  if (response.ok) {
    return { ok: true, page: (await response.json()) as AdminAccountPage }
  }
  return { ok: false, code: await readErrorCode(response) }
}

/** Calls PATCH /api/admin/users/{id}; `code` is the two-factor code that unblocking needs. */
export async function changeAccountStatus(
  id: string,
  status: AccountStatusChange,
  code?: string,
): Promise<AccountChangeResult> {
  const response = await fetch(`${ACCOUNTS_URL}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, code }),
  })
  if (response.ok) {
    return { ok: true, account: (await response.json()) as AdminAccount }
  }
  return { ok: false, code: await readErrorCode(response) }
}
