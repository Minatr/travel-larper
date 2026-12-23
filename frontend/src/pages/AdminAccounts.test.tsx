import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { AccountCounts, AdminAccount } from '../models/admin.ts'
import type { CurrentUser } from '../models/auth.ts'
import { preloadPages, routes } from '../routes.ts'

// The globe and the admin panel, loaded on demand in the app: loaded first, for the pages to show at once.
beforeAll(preloadPages)

const ADMIN_ID = '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60'
const FIRST_PAGE = '/api/admin/users'

const admin: CurrentUser = {
  id: ADMIN_ID,
  displayName: 'Admin',
  email: 'admin@example.com',
  status: 'active',
  role: 'admin',
  twoFactor: 'verified',
}

function account(email: string, status: AdminAccount['status'], role: AdminAccount['role'] = 'user'): AdminAccount {
  const name = email.split('@')[0]
  return {
    id: `id-${name}`,
    email,
    displayName: name,
    status,
    role,
    createdAt: '2026-11-01T12:00:00Z',
    statusChangedAt: '2026-11-20T12:00:00Z',
  }
}

const pendingUser = account('pending@example.com', 'pending')
const activeUser = account('active@example.com', 'active')
const suspendedAdmin = account('other-admin@example.com', 'suspended', 'admin')
const self: AdminAccount = { ...account('admin@example.com', 'active', 'admin'), id: ADMIN_ID }

// Answers GET /api/auth/me with the admin, and the other URLs from `answers` (404 when missing).
function stubApi(answers: Record<string, () => Response | Promise<Response>>) {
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

// The counts follow the accounts of the page, unless given.
function page(accounts: AdminAccount[], nextCursor?: string, counts?: AccountCounts) {
  const counted = counts ?? {
    pending: accounts.filter((item) => item.status === 'pending').length,
    active: accounts.filter((item) => item.status === 'active').length,
    suspended: accounts.filter((item) => item.status === 'suspended').length,
    refused: accounts.filter((item) => item.status === 'refused').length,
  }
  return () => Response.json({ accounts, nextCursor, counts: counted })
}

function renderPanel() {
  const router = createMemoryRouter(routes, { initialEntries: ['/admin/accounts'] })
  render(<RouterProvider router={router} />)
}

async function card(email: string) {
  return within((await screen.findByText(email)).closest('li') as HTMLElement)
}

// Approves the account `email` from its card: the dialog, then the two-factor code.
async function approve(email: string) {
  fireEvent.click((await card(email)).getByRole('button', { name: 'Approve' }))
  const dialog = await screen.findByRole('alertdialog', { name: `Approve ${email}?` })
  fireEvent.change(within(dialog).getByLabelText('Code from the app'), { target: { value: '123456' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))
  return dialog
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
    // One's own account: no action, said as such.
    expect((await card('admin@example.com')).queryAllByRole('button')).toEqual([])
    expect((await card('admin@example.com')).getByText('Your account')).toBeInTheDocument()
  })

  it('asks for a two-factor code to approve a pending account', async () => {
    const fetchMock = stubApi({
      [FIRST_PAGE]: page([pendingUser]),
      [`/api/admin/users/${pendingUser.id}/approve`]: () => Response.json({ ...pendingUser, status: 'active' }),
    })
    renderPanel()

    await approve('pending@example.com')

    expect(await (await card('pending@example.com')).findByRole('button', { name: 'Suspend' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/users/${pendingUser.id}/approve`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ code: '123456' }) }),
    )
  })

  it('keeps the account pending with a wrong code, and closes on cancel', async () => {
    stubApi({
      [FIRST_PAGE]: page([pendingUser]),
      [`/api/admin/users/${pendingUser.id}/approve`]: () =>
        Response.json({ code: 'invalid_two_factor_code', message: '' }, { status: 400 }),
    })
    renderPanel()

    const dialog = await approve('pending@example.com')

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This code is incorrect')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect((await card('pending@example.com')).getByRole('button', { name: 'Approve' })).toBeInTheDocument()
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
      [`/api/admin/users/${suspendedAdmin.id}/unblock`]: () => Response.json({ ...suspendedAdmin, status: 'active' }),
    })
    renderPanel()

    fireEvent.click((await card('other-admin@example.com')).getByRole('button', { name: 'Unblock' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Unblock other-admin@example.com?' })
    fireEvent.change(within(dialog).getByLabelText('Code from the app'), { target: { value: '123456' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Unblock' }))

    expect(await (await card('other-admin@example.com')).findByText('Active')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/users/${suspendedAdmin.id}/unblock`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ code: '123456' }) }),
    )
  })

  it('filters by status and loads the next page', async () => {
    const fetchMock = stubApi({
      [FIRST_PAGE]: page([activeUser], 'after-active'),
      '/api/admin/users?cursor=after-active': page([pendingUser]),
      '/api/admin/users?status=pending': page([pendingUser]),
    })
    renderPanel()

    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('pending@example.com')).toBeInTheDocument()
    expect(screen.getByText('active@example.com')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /^To approve/ }))
    // The previous list stays, faded, until the filtered one comes.
    await waitFor(() => expect(screen.queryByText('active@example.com')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/users?status=pending')
  })

  it('dates a suspended or refused account from its change of status, the others from their sign-up', async () => {
    stubApi({ [FIRST_PAGE]: page([pendingUser, suspendedAdmin]) })
    renderPanel()

    expect(await (await card('pending@example.com')).findByText('Signed up on Nov 1')).toBeInTheDocument()
    expect((await card('other-admin@example.com')).getByText('Suspended on Nov 20')).toBeInTheDocument()
  })

  it('shows the counts by status on the tabs, and moves one on an approval', async () => {
    stubApi({
      [FIRST_PAGE]: page([pendingUser], undefined, { pending: 3, active: 6, suspended: 1, refused: 0 }),
      [`/api/admin/users/${pendingUser.id}/approve`]: () => Response.json({ ...pendingUser, status: 'active' }),
    })
    renderPanel()

    expect(await screen.findByRole('tab', { name: 'All 10' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'To approve 3' })).toBeInTheDocument()
    await approve('pending@example.com')

    expect(await screen.findByRole('tab', { name: 'To approve 2' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Active 7' })).toBeInTheDocument()
  })

  it('searches by name or email once the typing pauses, and says when nothing matches', async () => {
    const fetchMock = stubApi({
      [FIRST_PAGE]: page([pendingUser, activeUser]),
      '/api/admin/users?q=nobody': page([], undefined, { pending: 1, active: 1, suspended: 0, refused: 0 }),
    })
    renderPanel()
    await screen.findByText('pending@example.com')

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search an account' }), { target: { value: ' nobody ' } })

    expect(await screen.findByText('No match')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/users?q=nobody')
    // Typed once, asked once: no request per letter.
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('q='))).toHaveLength(1)
  })

  it('keeps an approval made while the next page loads, without listing the account twice', async () => {
    let answerNextPage: (response: Response) => void = () => {}
    stubApi({
      [FIRST_PAGE]: page([pendingUser], 'after-pending'),
      '/api/admin/users?cursor=after-pending': () => new Promise((resolve) => (answerNextPage = resolve)),
      [`/api/admin/users/${pendingUser.id}/approve`]: () => Response.json({ ...pendingUser, status: 'active' }),
    })
    renderPanel()

    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
    await approve('pending@example.com')
    await (await card('pending@example.com')).findByRole('button', { name: 'Suspend' })
    // Approved meanwhile, the account now sorts after the cursor: the next page brings it again.
    answerNextPage(
      Response.json({
        accounts: [{ ...pendingUser, status: 'active' }, activeUser],
        counts: { pending: 0, active: 2, suspended: 0, refused: 0 },
      }),
    )

    expect(await screen.findByText('active@example.com')).toBeInTheDocument()
    expect(screen.getAllByText('pending@example.com')).toHaveLength(1)
    expect((await card('pending@example.com')).getByRole('button', { name: 'Suspend' })).toBeInTheDocument()
  })

  it('tells when an account changed before its approval', async () => {
    stubApi({
      [FIRST_PAGE]: page([pendingUser]),
      [`/api/admin/users/${pendingUser.id}/approve`]: () =>
        Response.json({ code: 'invalid_status_transition', message: '' }, { status: 409 }),
    })
    renderPanel()

    const dialog = await approve('pending@example.com')

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This account changed in the meantime: the list was reloaded.',
    )
  })

  it('goes back to the code screen when the verification expired', async () => {
    stubApi({
      [FIRST_PAGE]: () => Response.json({ code: 'two_factor_required', message: '' }, { status: 403 }),
    })
    renderPanel()

    expect(await screen.findByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
  })
})
