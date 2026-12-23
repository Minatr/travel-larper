import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { CurrentUser } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'
import { stubFetch } from '../test/fetch.ts'

beforeAll(preloadPages)

const PHOTO_URL = '/api/account/photo/0123456789abcdef0123456789abcdef'

function activeUser(photoUrl?: string): CurrentUser {
  return {
    id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
    displayName: 'Martin B.',
    email: 'martin@example.com',
    status: 'active',
    role: 'user',
    ...(photoUrl === undefined ? {} : { photoUrl }),
  }
}

async function openEditor(answer: Response, user: CurrentUser) {
  const fetchMock = stubFetch(answer, user)
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/profile'] })} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Change the photo' }))
  return { fetchMock, dialog: await screen.findByRole('dialog', { name: 'Your photo' }) }
}

describe('profile photo', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('opens on the photo, ready to choose an image', async () => {
    const { dialog } = await openEditor(new Response(null, { status: 204 }), activeUser())

    expect(within(dialog).getByRole('button', { name: 'Choose an image' })).toBeInTheDocument()
    // Nothing to remove yet.
    expect(within(dialog).queryByRole('button', { name: 'Remove the photo' })).toBeNull()
  })

  it('removes the photo, and closes', async () => {
    const { fetchMock, dialog } = await openEditor(Response.json(activeUser()), activeUser(PHOTO_URL))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove the photo' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(fetchMock).toHaveBeenCalledWith('/api/account/photo', { method: 'DELETE' })
  })

  it('tells when the photos are not available', async () => {
    const { dialog } = await openEditor(
      Response.json({ code: 'photos_unavailable', message: '' }, { status: 503 }),
      activeUser(PHOTO_URL),
    )

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove the photo' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Photos are not available for now.')
  })
})
