import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../models/auth.ts'

/** Why a new password, typed twice, is refused before calling the API. */
export type NewPasswordProblem = 'password_too_short' | 'password_too_long' | 'password_mismatch'

/** Checks a new password like the server (length, counted in characters) and against its confirmation. */
export function checkNewPassword(password: string, confirmation: string): NewPasswordProblem | null {
  // Counted like the server does: by character, an emoji counting for one.
  const length = [...password].length
  if (length < PASSWORD_MIN_LENGTH) {
    return 'password_too_short'
  }
  if (length > PASSWORD_MAX_LENGTH) {
    return 'password_too_long'
  }
  if (password !== confirmation) {
    return 'password_mismatch'
  }
  return null
}
