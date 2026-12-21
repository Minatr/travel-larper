import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AccountStatus } from '../models/auth.ts'
import { AuthContext, type AuthState } from './authContext.ts'
import { usePlaces } from './usePlaces.ts'

function userWith(status: AccountStatus): AuthState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Bob', email: 'bob@example.com', status, role: 'user' },
  }
}

function renderWith(auth: AuthState) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AuthContext
      value={{
        state: auth,
        notice: null,
        signedIn: () => {},
        refreshed: () => {},
        expireAdminVerification: () => {},
        signOut: () => Promise.resolve(),
        accountDeleted: () => {},
      }}
    >
      {children}
    </AuthContext>
  )
  return renderHook(() => usePlaces('FR'), { wrapper })
}

describe('usePlaces', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("loads an active account's places", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json([]))),
    )
    const { result } = renderWith(userWith('active'))

    expect(result.current.state).toEqual({ kind: 'loading' })
    await waitFor(() => expect(result.current.state).toEqual({ kind: 'ready', places: [] }))
    expect(fetch).toHaveBeenCalledWith('/api/places?country=FR', expect.anything())
  })

  it.each<[string, AuthState]>([
    ['a visitor', { status: 'anonymous' }],
    ['a pending account', userWith('pending')],
    ['a suspended account', userWith('suspended')],
  ])('asks nothing for %s', (_, auth) => {
    vi.stubGlobal('fetch', vi.fn())
    const { result } = renderWith(auth)

    expect(result.current.state).toEqual({ kind: 'locked' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('says when the places cannot load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
    )
    const { result } = renderWith(userWith('active'))

    await waitFor(() => expect(result.current.state).toEqual({ kind: 'failed' }))
  })
})
