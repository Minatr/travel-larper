import type { components } from './api.gen.ts'

/** Body of POST /api/auth/register. */
export type RegisterRequest = components['schemas']['RegisterRequest']

/** Body of POST /api/auth/login. */
export type LoginRequest = components['schemas']['LoginRequest']

/** The logged-in user, as returned by login and GET /api/auth/me. */
export type CurrentUser = components['schemas']['CurrentUser']

/** Status of an account: only an active one can use the app beyond the public pages. */
export type AccountStatus = CurrentUser['status']

/** The statuses that block an account, each with its own message (AccountPage). */
export type InactiveAccountStatus = Exclude<AccountStatus, 'active'>

/** Page that tells an inactive account why it is blocked. */
export const ACCOUNT_PATH = '/account'

/** Whether the admin routes are open to an admin session; absent for a user who is not an admin. */
export type TwoFactorState = NonNullable<CurrentUser['twoFactor']>

/** The secret an admin scans, or types, in an authenticator app; returned once, by the enrollment. */
export type TwoFactorEnrollment = components['schemas']['TwoFactorEnrollment']

/** The admin panel, open to admins only. */
export const ADMIN_PATH = '/admin'

/** Same bounds as `RegisterRequest.password` in openapi.yaml. */
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128
