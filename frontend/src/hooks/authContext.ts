import { createContext } from 'react'

import type { CurrentUser } from '../models/auth.ts'

/** Who is using the app; `loading` until GET /api/auth/me answers. */
export type AuthState = { status: 'loading' } | { status: 'anonymous' } | { status: 'authenticated'; user: CurrentUser }

/** A short note confirming a login, a logout or a deletion just done, shown under the header for a few seconds. */
export type AuthNotice = 'signedIn' | 'signedOut' | 'accountDeleted' | null

/** What AuthProvider shares with the whole app. */
export type AuthContextValue = {
  state: AuthState
  notice: AuthNotice
  signedIn: (user: CurrentUser) => void
  /** Updates the user without a notice: the same session, reloaded or verified, is no new login. */
  refreshed: (user: CurrentUser) => void
  /** Marks the admin routes closed again, after the server said the two-factor verification expired. */
  expireAdminVerification: () => void
  signOut: () => Promise<void>
  /** Leaves an account just deleted: its session went with it, nothing to close. */
  accountDeleted: () => void
}

/** Filled by AuthProvider, read with useAuth. */
export const AuthContext = createContext<AuthContextValue | null>(null)
