/**
 * The address last signed up with in this tab, so that coming back to the sign-up page shows its pending account
 * rather than an empty form. A convenience only: the server is what refuses a second account for the same address.
 * Kept for the tab's life only (sessionStorage), so that the next person on a shared computer does not see it. The
 * storage can be unavailable (some private modes): the page then simply shows the form.
 */
const STORAGE_KEY = 'registeredEmail'

/** The address signed up with in this tab, or null. */
export function readRegisteredEmail(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

/** Remembers the address just signed up with. */
export function rememberRegisteredEmail(email: string): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, email)
  } catch {
    // Storage unavailable: the pending screen only lasts until the page is closed.
  }
}

/** Forgets it: another account is wanted, or the account logged in. */
export function forgetRegisteredEmail(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage unavailable: nothing was remembered.
  }
}
