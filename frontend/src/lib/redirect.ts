import { ACCOUNT_PATH, ADMIN_PATH } from '../models/auth.ts'
import { PROFILE_PATH } from './profileSections.ts'

const HOME = '/'

/** The pages that need an account, their subpages included. */
const ACCOUNT_PAGES = [ADMIN_PATH, ACCOUNT_PATH, PROFILE_PATH]

/**
 * The page to open after login: only a path of this site, so a crafted link
 * (`/login?redirect=https://evil.example`) cannot send the user elsewhere.
 */
export function safeRedirect(target: string | null): string {
  if (target === null || !target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\')) {
    return HOME
  }
  return target
}

/**
 * The query string that brings the login page back to `path` (pathname and search) once logged in; empty from the
 * home page, where the login page goes anyway.
 */
export function redirectQuery(path: string): string {
  return path === HOME ? '' : `?redirect=${encodeURIComponent(path)}`
}

/**
 * Where to stay after logging out from `pathname`: the globe from a page that needs an account (it would ask to log in
 * again, then bring back there), else the same page (a country stays open).
 */
export function afterLogout(pathname: string): string | null {
  return ACCOUNT_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`)) ? HOME : null
}
