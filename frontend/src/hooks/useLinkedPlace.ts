import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { FoundPlace, LinkedPlace } from '../models/place.ts'
import { type LinkError, readMapsLink } from '../services/placeFinder.ts'

/** Waited after the last change before reading the link: a link typed by hand is read once, not at every letter. */
const TYPING_PAUSE_MS = 300

/**
 * The place of a Google Maps link: nothing to read (`idle`), under way, the place as a place found online (a dropped
 * pin with an empty name), or why there is none.
 */
export type LinkedPlaceSearch =
  { kind: 'idle' } | { kind: 'loading' } | { kind: 'ready'; place: FoundPlace } | { kind: 'failed'; error: LinkError }

type Answer = { text: string; result: { place: FoundPlace } | { error: LinkError } }

/**
 * Reads the place of the Google Maps link in `text` when `enabled` (an active account, a Google Maps link): the
 * reading of an older text is cancelled.
 */
export function useLinkedPlace(text: string, enabled: boolean): LinkedPlaceSearch {
  const { i18n } = useTranslation()
  const language = i18n.language.startsWith('fr') ? 'fr' : 'en'
  const wanted = text.trim()
  const [answer, setAnswer] = useState<Answer | null>(null)

  useEffect(() => {
    if (!enabled) {
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      readMapsLink(wanted, language, controller.signal)
        .then((result) =>
          setAnswer({ text: wanted, result: result.ok ? { place: asFound(result.value) } : { error: result.error } }),
        )
        // Only an AbortError: a newer text replaced it.
        .catch(() => {})
    }, TYPING_PAUSE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [enabled, wanted, language])

  if (!enabled) {
    return { kind: 'idle' }
  }
  if (answer === null || answer.text !== wanted) {
    return { kind: 'loading' }
  }
  return 'place' in answer.result
    ? { kind: 'ready', place: answer.result.place }
    : { kind: 'failed', error: answer.result.error }
}

// The same shape as a place found online, to be sorted and chosen like one.
function asFound({ name, address, latitude, longitude, country, category }: LinkedPlace): FoundPlace {
  return { name: name ?? '', address, latitude, longitude, country: country ?? '', category }
}
