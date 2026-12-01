import { type Dispatch, type RefObject, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react'

import { fetchCountryNote, saveCountryNote } from '../services/countryNotes.ts'

/** Saved this long after the last keystroke: one request per pause, not per letter. */
const SAVE_DELAY_MS = 1000
/** A failed save is tried again after this long, with the latest text. */
const RETRY_DELAY_MS = 5000

/** Where the latest text stands: being typed, being saved, saved, or not saved (tried again soon). */
export type NoteSaveStatus = 'editing' | 'saving' | 'saved' | 'failed'

/** State of the user's note on a country. */
export type CountryNoteState =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; text: string; status: NoteSaveStatus | null }

/**
 * The user's note on the country `code` (upper case), saved on its own a second after the last keystroke. A failed
 * save keeps the text and tries again; leaving the page with unsaved text saves it once more. For an active account
 * only: the routes refuse the others.
 */
export function useCountryNote(code: string) {
  const [state, setState] = useState<StateHolder>({
    code: '',
    value: { kind: 'loading' },
  })
  // The text typed, and the last text the server has: compared to know what is left to save.
  const latest = useRef('')
  const saved = useRef('')
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    const controller = new AbortController()
    fetchCountryNote(code, controller.signal)
      .then((note) => {
        latest.current = note.note
        saved.current = note.note
        setState({ code, value: { kind: 'ready', text: note.note, status: null } })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error('country note failed to load', error)
          setState({ code, value: { kind: 'failed' } })
        }
      })
    return () => {
      controller.abort()
      window.clearTimeout(timer.current)
      // Leaving with text not saved yet: one last try, without anyone left to tell.
      if (latest.current !== saved.current) {
        saveCountryNote(code, latest.current).catch((error: unknown) => {
          console.error('country note failed to save on leaving', error)
        })
      }
    }
  }, [code])

  const change = useCallback(
    (text: string) => {
      latest.current = text
      setState((current) =>
        current.value.kind === 'ready' ? { ...current, value: { kind: 'ready', text, status: 'editing' } } : current,
      )
      window.clearTimeout(timer.current)
      const saver: Saver = { code, latest, saved, timer, setState }
      timer.current = window.setTimeout(() => void saveLatest(saver), SAVE_DELAY_MS)
    },
    [code],
  )

  // An answer for another country is not this one's: loading until its own comes.
  return { state: state.code === code ? state.value : ({ kind: 'loading' } as const), change }
}

type StateHolder = { code: string; value: CountryNoteState }

/** What saving needs from the hook: the refs it compares and the state it updates. */
type Saver = {
  code: string
  latest: RefObject<string>
  saved: RefObject<string>
  timer: RefObject<number | undefined>
  setState: Dispatch<SetStateAction<StateHolder>>
}

// Outside the hook so that a failed save can schedule itself again.
async function saveLatest(saver: Saver) {
  const { code, latest, saved, timer, setState } = saver
  const text = latest.current
  setState((current) => withStatus(current, 'saving'))
  try {
    await saveCountryNote(code, text)
    saved.current = text
    // Typed again meanwhile: the next pause saves the rest.
    setState((current) => withStatus(current, latest.current === text ? 'saved' : 'editing'))
  } catch (error: unknown) {
    console.error('country note failed to save', error)
    setState((current) => withStatus(current, 'failed'))
    timer.current = window.setTimeout(() => void saveLatest(saver), RETRY_DELAY_MS)
  }
}

function withStatus(current: StateHolder, status: NoteSaveStatus): StateHolder {
  return current.value.kind === 'ready' ? { ...current, value: { ...current.value, status } } : current
}
