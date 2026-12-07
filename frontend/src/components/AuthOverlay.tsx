import type { ComponentProps } from 'react'
import { Navigate, useSearchParams } from 'react-router'

import { useAuth } from '../hooks/useAuth.ts'
import { useShownCountry } from '../hooks/useShownCountry.ts'
import { countryPath, linkStateOver } from '../lib/authLinkState.ts'
import { safeRedirect } from '../lib/redirect.ts'
import { ACCOUNT_PATH } from '../models/auth.ts'
import { TagOverlay } from './TagOverlay.tsx'

/**
 * The login and sign-up pages: a {@link TagOverlay}, for visitors only. Logged in (just now, or already when the page
 * opened), an active account goes on to the page given by `?redirect=` (else the country page behind the tag), any
 * other to the page that tells it why, over the same country page.
 */
export function AuthOverlay(props: ComponentProps<typeof TagOverlay>) {
  const [searchParams] = useSearchParams()
  const { state } = useAuth()
  const over = useShownCountry()

  if (state.status === 'authenticated') {
    if (state.user.status !== 'active') {
      return <Navigate to={ACCOUNT_PATH} state={linkStateOver(over)} replace />
    }
    const fallback = over === null ? null : countryPath(over)
    return <Navigate to={safeRedirect(searchParams.get('redirect') ?? fallback)} replace />
  }
  return <TagOverlay {...props} />
}
