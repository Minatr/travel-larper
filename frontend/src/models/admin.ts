import type { components } from './api.gen.ts'

/** An account as the admin panel lists it. */
export type AdminAccount = components['schemas']['AdminAccount']

/** One page of accounts, and the cursor of the next one. */
export type AdminAccountPage = components['schemas']['AdminAccountPage']

/** Status of an account, also the filter of the list. */
export type AccountStatus = components['schemas']['AccountStatus']

/** A status an admin can give an account. */
export type AccountStatusChange = components['schemas']['UpdateAccountStatusRequest']['status']

/** What an admin can do to an account; unblocking needs a two-factor code. */
export type AccountAction = 'approve' | 'refuse' | 'suspend' | 'unblock'
