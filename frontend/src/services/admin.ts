import type { AccountStatus, AccountStatusChange, AdminAccount, AdminAccountPage } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { readErrorCode } from './apiError.ts'

const ACCOUNTS_URL = '/api/admin/users'

/** Outcome of a page of accounts. */
export type AccountPageResult = { ok: true; page: AdminAccountPage } | { ok: false; code: ApiErrorCode }

/** Outcome of a status change. */
export type AccountChangeResult = { ok: true; account: AdminAccount } | { ok: false; code: ApiErrorCode }

/**
 * Calls GET /api/admin/users: the accounts of `status` (all when null) whose name or email contains `search` (all when
 * empty), the first page without `cursor`. Throws only if the API is unreachable.
 */
export async function listAccounts(
  status: AccountStatus | null,
  search: string,
  cursor?: string,
): Promise<AccountPageResult> {
  const query = new URLSearchParams()
  if (status) {
    query.set('status', status)
  }
  if (search) {
    query.set('q', search)
  }
  if (cursor) {
    query.set('cursor', cursor)
  }
  const response = await fetch(query.size > 0 ? `${ACCOUNTS_URL}?${query.toString()}` : ACCOUNTS_URL)
  if (response.ok) {
    return { ok: true, page: (await response.json()) as AdminAccountPage }
  }
  return { ok: false, code: await readErrorCode(response) }
}

/** Calls PATCH /api/admin/users/{id} to refuse or suspend an account. */
export async function changeAccountStatus(id: string, status: AccountStatusChange): Promise<AccountChangeResult> {
  return sendAccountChange(`${ACCOUNTS_URL}/${encodeURIComponent(id)}`, 'PATCH', { status })
}

/** Calls POST /api/admin/users/{id}/approve with the two-factor code of the admin. */
export async function approveAccount(id: string, code: string): Promise<AccountChangeResult> {
  return sendAccountChange(`${ACCOUNTS_URL}/${encodeURIComponent(id)}/approve`, 'POST', { code })
}

/** Calls POST /api/admin/users/{id}/unblock with the two-factor code of the admin. */
export async function unblockAccount(id: string, code: string): Promise<AccountChangeResult> {
  return sendAccountChange(`${ACCOUNTS_URL}/${encodeURIComponent(id)}/unblock`, 'POST', { code })
}

async function sendAccountChange(url: string, method: string, body: object): Promise<AccountChangeResult> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (response.ok) {
    return { ok: true, account: (await response.json()) as AdminAccount }
  }
  return { ok: false, code: await readErrorCode(response) }
}
