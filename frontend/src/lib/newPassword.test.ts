import { describe, expect, it } from 'vitest'

import { checkNewPassword } from './newPassword.ts'

describe('checkNewPassword', () => {
  const tests = [
    { name: 'long enough and confirmed', password: '12345678', confirmation: '12345678', want: null },
    { name: 'too short', password: '1234567', confirmation: '1234567', want: 'password_too_short' },
    { name: 'counted in characters', password: '🙂🙂🙂🙂🙂🙂🙂🙂', confirmation: '🙂🙂🙂🙂🙂🙂🙂🙂', want: null },
    { name: 'too long', password: 'x'.repeat(129), confirmation: 'x'.repeat(129), want: 'password_too_long' },
    { name: 'confirmation differs', password: '12345678', confirmation: '12345679', want: 'password_mismatch' },
  ]

  it.each(tests)('$name', ({ password, confirmation, want }) => {
    expect(checkNewPassword(password, confirmation)).toBe(want)
  })
})
