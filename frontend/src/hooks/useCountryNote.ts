import { type Dispatch, type RefObject, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react'

import { fetchCountryNote, NoteRequestError, saveCountryNote } from '../services/countryNotes.ts'

/** Saved this long after the last keystroke: one request per pause, not per letter. */
const SAVE_DELAY_MS = 1000
/** A save that failed for a passing reason is tried again after this long, with the latest text. */
const RETRY_DELAY_MS = 5000
/** From this status on, the server failed: worth trying again. */
const SERVER_ERROR_STATUS = 500
/** Too many requests: worth trying again later. */
const TOO_MANY_REQUESTS_STATUS = 429

/**
 * Where the latest text stands: being typed, being saved, saved, not saved but tried again soon (failed), or refused
 * by the server and not tried again until the next change (rejected).
 */
export type NoteSaveStatus = 'editing' | 'saving' | 'saved' | 'failed' | 'rejected'

/** State of the user's note on a country. */
export type CountryNoteState =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; text: string; status: NoteSaveStatus | null }

/**
 * The user's note on the country `code` (upper case), saved on its own a second after the last keystroke, one request
 * at a time. A save that fails for a passing reason is tried again while the note is on screen. Text not saved yet is
 * sent once more when the note leaves the screen, and when the tab is hidden or closed. For an active account only:
 * the routes refuse the others.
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
  const saving = useRef(false)
  // False once the note has left the screen: nothing is scheduled any more.
  const active = useRef(false)

  useEffect(() => {
    active.current = true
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

    // React is not told when the tab closes, and the browser then cuts the requests under way: the text left is sent
    // when the tab is hidden (often the last sure moment on a phone) or closed, with keepalive.
    const sendWhatIsLeft = () => {
      if (latest.current !== saved.current) {
        saveCountryNote(code, latest.current, true).catch((error: unknown) => {
          console.error('country note failed to save on leaving', error)
        })
      }
    }
    const sendWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        sendWhatIsLeft()
      }
    }
    window.addEventListener('pagehide', sendWhatIsLeft)
    document.addEventListener('visibilitychange', sendWhenHidden)
    return () => {
      active.current = false
      controller.abort()
      window.clearTimeout(timer.current)
      window.removeEventListener('pagehide', sendWhatIsLeft)
      document.removeEventListener('visibilitychange', sendWhenHidden)
      sendWhatIsLeft()
    }
  }, [code])

  const change = useCallback(
    (text: string) => {
      latest.current = text
      setState((current) =>
        current.value.kind === 'ready' ? { ...current, value: { kind: 'ready', text, status: 'editing' } } : current,
      )
      window.clearTimeout(timer.current)
      const saver: Saver = { code, latest, saved, timer, saving, active, setState }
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
  saving: RefObject<boolean>
  active: RefObject<boolean>
  setState: Dispatch<SetStateAction<StateHolder>>
}

// Outside the hook so that a save can schedule the next one.
async function saveLatest(saver: Saver) {
  const { code, latest, saved, timer, saving, active, setState } = saver
  // One request at a time: two could reach the server out of order, and the older text win. The one under way
  // schedules the rest when it ends.
  if (saving.current) {
    return
  }
  const text = latest.current
  saving.current = true
  setState((current) => withStatus(current, 'saving'))
  try {
    await saveCountryNote(code, text)
    saved.current = text
    saving.current = false
    if (!active.current) {
      return
    }
    if (latest.current === text) {
      setState((current) => withStatus(current, 'saved'))
      return
    }
    // Typed again meanwhile: the rest is saved after the usual pause.
    setState((current) => withStatus(current, 'editing'))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void saveLatest(saver), SAVE_DELAY_MS)
  } catch (error: unknown) {
    saving.current = false
    console.error('country note failed to save', error)
    if (!active.current) {
      return
    }
    if (!worthRetrying(error)) {
      setState((current) => withStatus(current, 'rejected'))
      return
    }
    setState((current) => withStatus(current, 'failed'))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void saveLatest(saver), RETRY_DELAY_MS)
  }
}

// A network error, a server failure or too many requests may pass; any other answer (note too long, account no longer
// active) would be refused again.
function worthRetrying(error: unknown): boolean {
  return (
    !(error instanceof NoteRequestError) ||
    error.status >= SERVER_ERROR_STATUS ||
    error.status === TOO_MANY_REQUESTS_STATUS
  )
}

function withStatus(current: StateHolder, status: NoteSaveStatus): StateHolder {
  return current.value.kind === 'ready' ? { ...current, value: { ...current.value, status } } : current
}
