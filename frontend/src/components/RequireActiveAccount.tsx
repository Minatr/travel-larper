import { Navigate, Outlet, useLocation } from 'react-router'

import { useAuth } from '../hooks/useAuth.ts'
import { redirectQuery } from '../lib/redirect.ts'
import { ACCOUNT_PATH } from '../models/auth.ts'
import { PageLoading } from './PageLoading.tsx'

/**
 * Guards the pages that need an active account (routes.ts): a visitor goes to the login page, which brings them back
 * here; an account pending, refused or suspended goes to the page telling why. The server refuses their data anyway:
 * this only spares them a page that could not load.
 */
export function RequireActiveAccount() {
  const { state } = useAuth()
  const { pathname, search } = useLocation()

  switch (state.status) {
    case 'loading':
      return <PageLoading />
    case 'anonymous':
      return <Navigate to={`/login${redirectQuery(pathname + search)}`} replace />
    case 'authenticated':
      return state.user.status === 'active' ? <Outlet /> : <Navigate to={ACCOUNT_PATH} replace />
  }
}
