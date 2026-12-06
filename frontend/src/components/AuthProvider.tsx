import { type ReactNode, useCallback, useEffect, useState } from 'react'

import { AuthContext, type AuthState } from '../hooks/authContext.ts'
import type { CurrentUser } from '../models/auth.ts'
import { fetchCurrentUser, logout } from '../services/auth.ts'

/**
 * Asks the API who is logged in, once, and shares the answer with every
 * page. The session cookie is HttpOnly.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    fetchCurrentUser()
      .then((user) => {
        if (!cancelled) {
          setState(user ? { status: 'authenticated', user } : { status: 'anonymous' })
        }
      })
      .catch((error: unknown) => {
        console.error('load current user failed', error)
        if (!cancelled) {
          setState({ status: 'anonymous' })
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Stable, so an effect can depend on it without running again at each render.
  const signedIn = useCallback((user: CurrentUser) => {
    setState({ status: 'authenticated', user })
  }, [])

  const expireAdminVerification = useCallback(() => {
    setState((current) =>
      current.status === 'authenticated' ? { ...current, user: { ...current.user, twoFactor: 'required' } } : current,
    )
  }, [])

  // Anonymous even when the logout fails: the server clears the cookie
  async function signOut() {
    try {
      await logout()
    } catch (error: unknown) {
      console.error('logout failed', error)
    }
    setState({ status: 'anonymous' })
  }

  return <AuthContext value={{ state, signedIn, expireAdminVerification, signOut }}>{children}</AuthContext>
}
