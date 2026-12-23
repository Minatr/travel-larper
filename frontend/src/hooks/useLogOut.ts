import { useLocation, useNavigate } from 'react-router'

import { afterLogout } from '../lib/redirect.ts'
import { useAuth } from './useAuth.ts'

/**
 * Logs out, leaving first a page that needs an account: logged out there, it would ask to log in again. Elsewhere, the
 * page stays (a country stays open).
 */
export function useLogOut(): () => void {
  const { signOut } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  return () => {
    const target = afterLogout(pathname)
    if (target !== null) {
      void navigate(target, { replace: true })
    }
    void signOut()
  }
}
