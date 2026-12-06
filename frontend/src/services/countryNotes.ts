import type { CountryNote } from '../models/country.ts'

const notesUrl = (code: string) => `/api/countries/${code}/notes`

/** A request on a note that the API answered with an error, with its HTTP status. */
export class NoteRequestError extends Error {
  /** HTTP status of the answer. */
  readonly status: number

  /** Creates a NoteRequestError: `message` for the logs, `status` to tell a passing error from a refusal. */
  constructor(message: string, status: number) {
    super(message)
    this.name = 'NoteRequestError'
    this.status = status
  }
}

/** Loads the user's note on the country `code` (upper case). Throws when the API cannot answer. */
export async function fetchCountryNote(code: string, signal?: AbortSignal): Promise<CountryNote> {
  const response = await fetch(notesUrl(code), { signal })
  if (!response.ok) {
    throw new NoteRequestError(`${code} note failed to load (HTTP ${response.status})`, response.status)
  }
  return (await response.json()) as CountryNote
}

/**
 * Saves the user's note on the country `code` (upper case); a blank note deletes it. With `keepalive`, the browser
 * finishes the request even once the page is closed (64 KB at most: a note is far below). Throws when it fails: a
 * NoteRequestError when the API answered, another error when it could not be reached.
 */
export async function saveCountryNote(code: string, note: string, keepalive = false): Promise<CountryNote> {
  const response = await fetch(notesUrl(code), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
    keepalive,
  })
  if (!response.ok) {
    throw new NoteRequestError(`${code} note failed to save (HTTP ${response.status})`, response.status)
  }
  return (await response.json()) as CountryNote
}
