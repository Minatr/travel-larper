import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { CurrentUser } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

// The globe, shown once the account is deleted, is loaded on demand in the app: loaded first.
beforeAll(preloadPages)

function activeUser(role: CurrentUser['role'] = 'user'): CurrentUser {
  return {
    id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
    displayName: 'Martin B.',
    email: 'martin@example.com',
    status: 'active',
    role,
  }
}

async function openSettings(answer: Response, user: CurrentUser = activeUser()) {
  const fetchMock = stubFetch(answer, user)
  const router = createMemoryRouter(routes, { initialEntries: ['/profile/settings'] })
  render(<RouterProvider router={router} />)
  const main = await screen.findByRole('main')
  await within(main).findByRole('heading', { name: 'Preferences' })
  return { fetchMock, router, main }
}

function openPasswordForm(main: HTMLElement) {
  fireEvent.click(within(main).getByRole('button', { name: 'Change the password' }))
}

function fill(main: HTMLElement, label: string, value: string) {
  fireEvent.change(within(main).getByLabelText(label), { target: { value } })
}

describe('profile settings', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('saves the language picked, then speaks it', async () => {
    const { fetchMock, main } = await openSettings(Response.json({ ...activeUser(), language: 'fr' }))

    fireEvent.click(within(main).getByRole('radio', { name: 'Français' }))

    expect(await within(main).findByRole('heading', { name: 'Préférences' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/account/preferences',
      expect.objectContaining({ method: 'PATCH', body: '{"language":"fr"}' }),
    )
  })

  it('checks the confirmation of the new password before calling the API', async () => {
    const { fetchMock, main } = await openSettings(new Response(null, { status: 204 }))

    openPasswordForm(main)
    fill(main, 'Current password', 'old password')
    fill(main, 'New password', 'new password')
    fill(main, 'Confirm the new password', 'new pasword')
    fireEvent.click(within(main).getByRole('button', { name: 'Save' }))

    expect(await within(main).findByRole('alert')).toHaveTextContent('The two passwords differ.')
    expect(fetchMock).not.toHaveBeenCalledWith('/api/account/password', expect.anything())
  })

  it('changes the password, then closes the form', async () => {
    const { fetchMock, main } = await openSettings(new Response(null, { status: 204 }))

    openPasswordForm(main)
    fill(main, 'Current password', 'old password')
    fill(main, 'New password', 'new password')
    fill(main, 'Confirm the new password', 'new password')
    fireEvent.click(within(main).getByRole('button', { name: 'Save' }))

    expect(await within(main).findByText(/Password changed/)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/account/password',
      expect.objectContaining({
        method: 'PUT',
        body: '{"currentPassword":"old password","newPassword":"new password"}',
      }),
    )
    expect(within(main).queryByLabelText('Current password')).toBeNull()
  })

  it('tells when the current password is wrong', async () => {
    const { main } = await openSettings(Response.json({ code: 'wrong_password', message: '' }, { status: 400 }))

    openPasswordForm(main)
    fill(main, 'Current password', 'guess')
    fill(main, 'New password', 'new password')
    fill(main, 'Confirm the new password', 'new password')
    fireEvent.click(within(main).getByRole('button', { name: 'Save' }))

    expect(await within(main).findByRole('alert')).toHaveTextContent('The current password is incorrect.')
    expect(within(main).getByLabelText('Current password')).toHaveAttribute('aria-invalid', 'true')
  })

  it('deletes the account with its password, then goes back to the globe logged out', async () => {
    const { fetchMock, router, main } = await openSettings(new Response(null, { status: 204 }))

    fireEvent.click(within(main).getByRole('button', { name: 'Delete my account' }))
    fill(main, 'Your password, to confirm', '12345678')
    fireEvent.click(within(main).getByRole('button', { name: 'Delete for good' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await screen.findByText('Your account is deleted.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/account',
      expect.objectContaining({ method: 'DELETE', body: '{"password":"12345678"}' }),
    )
  })

  it('keeps the account when the password to delete it is wrong', async () => {
    const { router, main } = await openSettings(Response.json({ code: 'wrong_password', message: '' }, { status: 400 }))

    fireEvent.click(within(main).getByRole('button', { name: 'Delete my account' }))
    fill(main, 'Your password, to confirm', 'guess')
    fireEvent.click(within(main).getByRole('button', { name: 'Delete for good' }))

    expect(await within(main).findByRole('alert')).toHaveTextContent('The password is incorrect.')
    expect(router.state.location.pathname).toBe('/profile/settings')
  })

  it('offers no deletion to an admin, deleted on the server only', async () => {
    const { main } = await openSettings(new Response(null, { status: 204 }), activeUser('admin'))

    expect(within(main).queryByRole('button', { name: 'Delete my account' })).toBeNull()
  })
})
