import type { CountryNote } from '../models/country.ts'

const notesUrl = (code: string) => `/api/countries/${code}/notes`

/** Loads the user's note on the country `code` (upper case). Throws when the API cannot answer. */
export async function fetchCountryNote(code: string, signal?: AbortSignal): Promise<CountryNote> {
  const response = await fetch(notesUrl(code), { signal })
  if (!response.ok) {
    throw new Error(`${code} note failed to load (HTTP ${response.status})`)
  }
  return (await response.json()) as CountryNote
}

/** Saves the user's note on the country `code` (upper case); a blank note deletes it. Throws when it fails. */
export async function saveCountryNote(code: string, note: string): Promise<CountryNote> {
  const response = await fetch(notesUrl(code), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  })
  if (!response.ok) {
    throw new Error(`${code} note failed to save (HTTP ${response.status})`)
  }
  return (await response.json()) as CountryNote
}
