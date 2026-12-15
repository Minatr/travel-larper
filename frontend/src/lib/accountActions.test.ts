import { describe, expect, it } from 'vitest'

import type { AdminAccount } from '../models/admin.ts'
import { actionErrorKey, availableActions } from './accountActions.ts'

const OWN_ID = 'own'

function account(status: AdminAccount['status'], role: AdminAccount['role'] = 'user', id = 'other'): AdminAccount {
  const createdAt = '2026-11-01T12:00:00Z'
  return { id, email: 'bob@example.com', displayName: 'Bob', status, role, createdAt, statusChangedAt: createdAt }
}

describe('availableActions', () => {
  it.each([
    ['pending user', account('pending'), ['approve', 'refuse']],
    ['active user', account('active'), ['suspend']],
    ['suspended user', account('suspended'), ['unblock']],
    ['refused user', account('refused'), ['unblock']],
    ['active admin', account('active', 'admin'), []],
    ['suspended admin', account('suspended', 'admin'), ['unblock']],
    ['own account', account('active', 'admin', OWN_ID), []],
  ])('offers the right actions on a %s', (_, target, expected) => {
    expect(availableActions(target, OWN_ID)).toEqual(expected)
  })
})

describe('actionErrorKey', () => {
  it.each([
    ['invalid_status_transition', 'admin.accounts.errors.changed'],
    ['unreachable', 'admin.twoFactor.errors.unreachable'],
    ['internal_error', 'admin.twoFactor.errors.generic'],
  ] as const)('explains %s', (reason, expected) => {
    expect(actionErrorKey(reason)).toBe(expected)
  })
})
