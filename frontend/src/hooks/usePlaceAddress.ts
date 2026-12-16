import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { Position } from '../lib/placeDraft.ts'
import { fetchPlaceAddress, type KnownAddress } from '../services/placeFinder.ts'

/** The address under a pin: on its way, found, or none (nothing known there, or the search not answering). */
export type PinAddress = { kind: 'loading' } | ({ kind: 'found' } & KnownAddress) | { kind: 'none' }

type Answer = { position: Position; address: KnownAddress | null }

/**
 * The approximate address of `position` (null: no pin), asked again only when the pin moves. Only for an active
 * account (`enabled`). Without it, the place is still added: the address only helps to check the pin.
 */
export function usePlaceAddress(position: Position | null, enabled: boolean): PinAddress {
  const { i18n } = useTranslation()
  const language = i18n.language.startsWith('fr') ? 'fr' : 'en'
  const [answer, setAnswer] = useState<Answer | null>(null)
  const asked = enabled ? position : null

  useEffect(() => {
    if (asked === null) {
      return
    }
    const controller = new AbortController()
    fetchPlaceAddress(asked, language, controller.signal)
      .then((result) => setAnswer({ position: asked, address: result.ok ? result.value : null }))
      // Only an AbortError: the pin moved again.
      .catch(() => {})
    return () => controller.abort()
  }, [asked, language])

  if (asked === null) {
    return { kind: 'none' }
  }
  if (answer === null || answer.position !== asked) {
    return { kind: 'loading' }
  }
  return answer.address === null ? { kind: 'none' } : { kind: 'found', ...answer.address }
}
