import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { MIN_ONLINE_QUERY_LENGTH } from '../lib/foundPlaces.ts'
import type { Position } from '../lib/placeDraft.ts'
import type { FoundPlace } from '../models/place.ts'
import { type SearchError, searchPlaces } from '../services/placeFinder.ts'

/** Waited after the last letter before searching online: a word typed in one go costs one search. */
const TYPING_PAUSE_MS = 300

/**
 * The online search for `query`: nothing to do (`idle`: too short, or not `enabled`), under way, its places, or why
 * there are none.
 */
export type OnlineSearch =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; places: FoundPlace[] }
  | { kind: 'failed'; error: SearchError }

type Answer = { query: string; result: { places: FoundPlace[] } | { error: SearchError } }

/**
 * Searches new places for `query` online, 300 ms after the last letter, near the map's center (`center`, read when
 * the search starts). A search overtaken by the next letter is cancelled. Only for an active account (`enabled`): the
 * API is theirs alone.
 */
export function useOnlineSearch(query: string, enabled: boolean, center: () => Position | null): OnlineSearch {
  const { i18n } = useTranslation()
  const language = i18n.language.startsWith('fr') ? 'fr' : 'en'
  const wanted = query.trim()
  const searching = enabled && [...wanted].length >= MIN_ONLINE_QUERY_LENGTH
  const [answer, setAnswer] = useState<Answer | null>(null)

  useEffect(() => {
    const near = center()
    if (!searching || near === null) {
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      searchPlaces(wanted, near, language, controller.signal)
        .then((result) =>
          setAnswer({ query: wanted, result: result.ok ? { places: result.value } : { error: result.error } }),
        )
        // Only an AbortError: a newer search replaced it.
        .catch(() => {})
    }, TYPING_PAUSE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [searching, wanted, language, center])

  if (!searching) {
    return { kind: 'idle' }
  }
  if (answer === null || answer.query !== wanted) {
    return { kind: 'loading' }
  }
  return 'places' in answer.result
    ? { kind: 'ready', places: answer.result.places }
    : { kind: 'failed', error: answer.result.error }
}
