import { fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AdminAccount } from '../models/admin.ts'
import type { CurrentUser } from '../models/auth.ts'
import { routes } from '../routes.ts'

const ADMIN_ID = '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60'
const FIRST_PAGE = '/api/admin/users?page=1'

const admin: CurrentUser = {
  id: ADMIN_ID,
  email: 'admin@example.com',
  status: 'active',
  role: 'admin',
  twoFactor: 'verified',
}

function account(email: string, status: AdminAccount['status'], role: AdminAccount['role'] = 'user'): AdminAccount {
  return { id: `id-${email.split('@')[0]}`, email, status, role, createdAt: '2026-11-01T12:00:00Z' }
}

const pendingUser = account('pending@example.com', 'pending')
const activeUser = account('active@example.com', 'active')
const suspendedAdmin = account('other-admin@example.com', 'suspended', 'admin')
const self: AdminAccount = { ...account('admin@example.com', 'active', 'admin'), id: ADMIN_ID }

// Answers GET /api/auth/me with the admin, and the other URLs from `answers` (404 when missing).
function stubApi(answers: Record<string, () => Response>) {
  const fetchMock = vi.fn((url: string) => {
    if (url === '/api/auth/me') {
      return Promise.resolve(Response.json(admin))
    }
    const answer = answers[url]
    return Promise.resolve(answer ? answer() : new Response(null, { status: 404 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function page(accounts: AdminAccount[], hasMore = false) {
  return () => Response.json({ accounts, hasMore })
}

function renderPanel() {
  const router = createMemoryRouter(routes, { initialEntries: ['/admin'] })
  render(<RouterProvider router={router} />)
}

async function card(email: string) {
  return within((await screen.findByText(email)).closest('li') as HTMLElement)
}

describe('admin accounts', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('lists the accounts with the actions each one allows', async () => {
    stubApi({ [FIRST_PAGE]: page([pendingUser, activeUser, suspendedAdmin, self]) })
    renderPanel()

    expect((await card('pending@example.com')).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Approve',
      'Refuse',
    ])
    expect((await card('active@example.com')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Suspend'])
    expect((await card('other-admin@example.com')).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Unblock',
    ])
    expect((await card('admin@example.com')).queryAllByRole('button')).toEqual([])
  })

  it('approves a pending account at once', async () => {
    const fetchMock = stubApi({
      [FIRST_PAGE]: page([pendingUser]),
      [`/api/admin/users/${pendingUser.id}`]: () => Response.json({ ...pendingUser, status: 'active' }),
    })
    renderPanel()

    fireEvent.click((await card('pending@example.com')).getByRole('button', { name: 'Approve' }))

    expect(await (await card('pending@example.com')).findByRole('button', { name: 'Suspend' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/users/${pendingUser.id}`,
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status: 'active' }) }),
    )
  })

  it('asks to confirm a suspension', async () => {
    const fetchMock = stubApi({
      [FIRST_PAGE]: page([activeUser]),
      [`/api/admin/users/${activeUser.id}`]: () => Response.json({ ...activeUser, status: 'suspended' }),
    })
    renderPanel()

    fireEvent.click((await card('active@example.com')).getByRole('button', { name: 'Suspend' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Suspend active@example.com?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }))

    expect(await (await card('active@example.com')).findByRole('button', { name: 'Unblock' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/users/${activeUser.id}`,
      expect.objectContaining({ body: JSON.stringify({ status: 'suspended' }) }),
    )
  })

  it('asks for a two-factor code to unblock', async () => {
    const fetchMock = stubApi({
      [FIRST_PAGE]: page([suspendedAdmin]),
      [`/api/admin/users/${suspendedAdmin.id}`]: () => Response.json({ ...suspendedAdmin, status: 'active' }),
    })
    renderPanel()

    fireEvent.click((await card('other-admin@example.com')).getByRole('button', { name: 'Unblock' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Unblock other-admin@example.com?' })
    fireEvent.change(within(dialog).getByLabelText('Code from the app'), { target: { value: '123456' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Unblock' }))

    await screen.findByText('Active')
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/users/${suspendedAdmin.id}`,
      expect.objectContaining({ body: JSON.stringify({ status: 'active', code: '123456' }) }),
    )
  })

  it('filters by status and loads the next page', async () => {
    const fetchMock = stubApi({
      [FIRST_PAGE]: page([activeUser], true),
      '/api/admin/users?page=2': page([pendingUser]),
      '/api/admin/users?page=1&status=pending': page([pendingUser]),
    })
    renderPanel()

    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('pending@example.com')).toBeInTheDocument()
    expect(screen.getByText('active@example.com')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Pending' }))
    await screen.findByRole('button', { name: 'Approve' })
    expect(screen.queryByText('active@example.com')).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/users?page=1&status=pending')
  })

  it('goes back to the code screen when the verification expired', async () => {
    stubApi({
      [FIRST_PAGE]: () => Response.json({ code: 'two_factor_required', message: '' }, { status: 403 }),
    })
    renderPanel()

    expect(await screen.findByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
  })
})
