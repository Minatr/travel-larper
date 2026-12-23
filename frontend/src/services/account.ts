import type { CurrentUser } from '../models/auth.ts'
import type { ApiErrorCode } from '../models/error.ts'
import type { Language } from '../i18n/languages.ts'
import { readErrorCode } from './apiError.ts'

const PREFERENCES_URL = '/api/account/preferences'
const PASSWORD_URL = '/api/account/password'
const ACCOUNT_URL = '/api/account'
const PHOTO_URL = '/api/account/photo'

/** Outcome of a change of the preferences or of the photo: the user as saved. */
export type PreferencesResult = { ok: true; user: CurrentUser } | { ok: false; code: ApiErrorCode }

/** Outcome of a change of the password, or of the deletion of the account. */
export type AccountActionResult = { ok: true } | { ok: false; code: ApiErrorCode }

/** Calls PATCH /api/account/preferences; throws only if the API is unreachable. */
export async function updateLanguage(language: Language): Promise<PreferencesResult> {
  return userResult(await sendJSON('PATCH', PREFERENCES_URL, { language }))
}

/** Calls PATCH /api/account/preferences with a new name; throws only if the API is unreachable. */
export async function updateDisplayName(displayName: string): Promise<PreferencesResult> {
  return userResult(await sendJSON('PATCH', PREFERENCES_URL, { displayName }))
}

/** Calls PUT /api/account/password; throws only if the API is unreachable. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<AccountActionResult> {
  return actionResult(await sendJSON('PUT', PASSWORD_URL, { currentPassword, newPassword }))
}

/** Calls DELETE /api/account; throws only if the API is unreachable. */
export async function deleteAccount(password: string): Promise<AccountActionResult> {
  return actionResult(await sendJSON('DELETE', ACCOUNT_URL, { password }))
}

/** Calls PUT /api/account/photo with a square JPEG; throws only if the API is unreachable. */
export async function uploadPhoto(photo: Blob): Promise<PreferencesResult> {
  return userResult(await fetch(PHOTO_URL, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: photo }))
}

/** Calls DELETE /api/account/photo; throws only if the API is unreachable. */
export async function removePhoto(): Promise<PreferencesResult> {
  return userResult(await fetch(PHOTO_URL, { method: 'DELETE' }))
}

async function userResult(response: Response): Promise<PreferencesResult> {
  if (response.ok) {
    return { ok: true, user: (await response.json()) as CurrentUser }
  }
  return { ok: false, code: await readErrorCode(response) }
}

async function actionResult(response: Response): Promise<AccountActionResult> {
  return response.ok ? { ok: true } : { ok: false, code: await readErrorCode(response) }
}

function sendJSON(method: string, url: string, body: unknown): Promise<Response> {
  return fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}
