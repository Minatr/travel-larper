import { useState } from 'react'

import type { Language } from '../i18n/languages.ts'
import { updateLanguage } from '../services/account.ts'
import { useAuth } from './useAuth.ts'

/** State of the language picker: the language being saved, or a failure to save it. */
export type LanguageSettingState = { kind: 'idle' } | { kind: 'saving'; language: Language } | { kind: 'failed' }

/** Saves the language chosen in the settings; the interface switches to it once saved (useAccountLanguage). */
export function useLanguageSetting() {
  const { refreshed } = useAuth()
  const [state, setState] = useState<LanguageSettingState>({ kind: 'idle' })

  async function choose(language: Language) {
    setState({ kind: 'saving', language })
    try {
      const result = await updateLanguage(language)
      if (!result.ok) {
        setState({ kind: 'failed' })
        return
      }
      refreshed(result.user)
      setState({ kind: 'idle' })
    } catch (error: unknown) {
      console.error('save language failed', error)
      setState({ kind: 'failed' })
    }
  }

  return { state, choose }
}
