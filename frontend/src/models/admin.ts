import type { components } from './api.gen.ts'

/** An account as the admin panel lists it. */
export type AdminAccount = components['schemas']['AdminAccount']

/** One page of accounts, and the cursor of the next one. */
export type AdminAccountPage = components['schemas']['AdminAccountPage']

/** How many accounts have each status, in the whole list. */
export type AccountCounts = components['schemas']['AccountCounts']

/** Status of an account, also the filter of the list. */
export type AccountStatus = components['schemas']['AccountStatus']

/** A status an admin can give an account. */
export type AccountStatusChange = components['schemas']['UpdateAccountStatusRequest']['status']

/** What an admin can do to an account; unblocking needs a two-factor code. */
export type AccountAction = 'approve' | 'refuse' | 'suspend' | 'unblock'

/** The sections of the admin panel, in the order of its bar: each one is also the end of its URL (/admin/accounts). */
export const ADMIN_SECTIONS = ['accounts'] as const

/** A section of the admin panel. */
export type AdminSection = (typeof ADMIN_SECTIONS)[number]

/** What the admin panel hands its sections (React Router's outlet context). */
export type AdminOutletContext = { ownId: string }

/** Same bound as the `q` parameter of GET /admin/users in openapi.yaml. */
export const ACCOUNT_SEARCH_MAX_LENGTH = 100
