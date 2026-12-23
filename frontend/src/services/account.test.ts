import { afterEach, describe, expect, it, vi } from 'vitest'

import { changePassword, deleteAccount, updateLanguage, uploadPhoto } from './account.ts'

function stubAnswer(response: Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(response)),
  )
}

describe('account service', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('saves the language and returns the user', async () => {
    const user = {
      id: 'u1',
      displayName: 'Bob',
      email: 'bob@example.com',
      status: 'active',
      role: 'user',
      language: 'fr',
    }
    stubAnswer(Response.json(user))

    await expect(updateLanguage('fr')).resolves.toEqual({ ok: true, user })
    expect(fetch).toHaveBeenCalledWith(
      '/api/account/preferences',
      expect.objectContaining({ method: 'PATCH', body: '{"language":"fr"}' }),
    )
  })

  it('changes the password', async () => {
    stubAnswer(new Response(null, { status: 204 }))

    await expect(changePassword('old password', 'new password')).resolves.toEqual({ ok: true })
    expect(fetch).toHaveBeenCalledWith(
      '/api/account/password',
      expect.objectContaining({
        method: 'PUT',
        body: '{"currentPassword":"old password","newPassword":"new password"}',
      }),
    )
  })

  it('returns the code of a refusal', async () => {
    stubAnswer(Response.json({ code: 'wrong_password', message: '' }, { status: 400 }))

    await expect(deleteAccount('guess')).resolves.toEqual({ ok: false, code: 'wrong_password' })
    expect(fetch).toHaveBeenCalledWith('/api/account', expect.objectContaining({ method: 'DELETE' }))
  })

  it('sends the photo as a JPEG', async () => {
    const user = { id: 'u1', displayName: 'Bob', email: 'bob@example.com', status: 'active', role: 'user' }
    stubAnswer(Response.json(user))
    const photo = new Blob(['jpeg'], { type: 'image/jpeg' })

    await expect(uploadPhoto(photo)).resolves.toEqual({ ok: true, user })
    expect(fetch).toHaveBeenCalledWith(
      '/api/account/photo',
      expect.objectContaining({ method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: photo }),
    )
  })
})
