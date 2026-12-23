import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { detectLanguage } from '../i18n/languages.ts'
import type { AuthState } from './authContext.ts'

/**
 * Speaks the language chosen in the profile once the user is known, at login as on load; the browser's language
 * otherwise, for a visitor or before any choice. Logging out goes back to the browser's.
 */
export function useAccountLanguage(state: AuthState) {
  const { i18n } = useTranslation()
  const known = state.status !== 'loading'
  const chosen = state.status === 'authenticated' ? state.user.language : undefined

  useEffect(() => {
    const wanted = chosen ?? detectLanguage(navigator.languages)
    // Only on a change: i18next re-renders every translated component even when the language stays the same.
    if (known && i18n.language !== wanted) {
      void i18n.changeLanguage(wanted)
    }
  }, [i18n, known, chosen])
}
