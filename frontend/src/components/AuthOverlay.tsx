import type { ComponentProps } from 'react'
import { Navigate, useSearchParams } from 'react-router'

import { useAuth } from '../hooks/useAuth.ts'
import { safeRedirect } from '../lib/redirect.ts'
import { ACCOUNT_PATH } from '../models/auth.ts'
import { TagOverlay } from './TagOverlay.tsx'

/**
 * The login and sign-up pages: a {@link TagOverlay}, for visitors only. Logged in (just now, or already when the page
 * opened), an active account goes on to the page given by `?redirect=`, any other to the page that tells it why.
 */
export function AuthOverlay(props: ComponentProps<typeof TagOverlay>) {
  const [searchParams] = useSearchParams()
  const { state } = useAuth()

  if (state.status === 'authenticated') {
    const target = state.user.status === 'active' ? safeRedirect(searchParams.get('redirect')) : ACCOUNT_PATH
    return <Navigate to={target} replace />
  }
  return <TagOverlay {...props} />
}
