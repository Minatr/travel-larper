import { useState } from 'react'

import { updateDisplayName } from '../services/account.ts'
import { useAuth } from './useAuth.ts'

/** State of the name being changed: saving, refused as at sign-up (`invalid`), or not saved for another reason. */
export type RenameState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'invalid' } | { kind: 'failed' }

/**
 * Saves a new name for the user, from their passport; once saved it shows everywhere (useAuth). `rename` says whether
 * it was saved.
 */
export function useRename() {
  const { refreshed } = useAuth()
  const [state, setState] = useState<RenameState>({ kind: 'idle' })

  async function rename(name: string): Promise<boolean> {
    setState({ kind: 'saving' })
    try {
      const result = await updateDisplayName(name)
      if (!result.ok) {
        setState({ kind: result.code === 'invalid_display_name' ? 'invalid' : 'failed' })
        return false
      }
      refreshed(result.user)
      setState({ kind: 'idle' })
      return true
    } catch (error: unknown) {
      console.error('rename failed', error)
      setState({ kind: 'failed' })
      return false
    }
  }

  return { state, rename, reset: () => setState({ kind: 'idle' }) }
}
