import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthState } from '../hooks/authContext.ts'
import type { PlaceDraftControls } from '../hooks/usePlaceDraft.ts'
import { EMPTY_FIELDS, type DraftFields } from '../lib/placeDraft.ts'
import type { AccountStatus } from '../models/auth.ts'
import { PlaceAskCard } from './PlaceDraftCards.tsx'
import { PlaceDraftPanel } from './PlaceDraftPanel.tsx'

const PARIS = { longitude: 2.3376, latitude: 48.8606 }

function userWith(status: AccountStatus): AuthState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Bob', email: 'bob@example.com', status, role: 'user' },
  }
}

function renderWith(auth: AuthState, children: ReactNode) {
  return render(
    <AuthContext
      value={{
        state: auth,
        notice: null,
        signedIn: () => {},
        expireAdminVerification: () => {},
        signOut: () => Promise.resolve(),
      }}
    >
      <MemoryRouter initialEntries={['/countries/FR']}>{children}</MemoryRouter>
    </AuthContext>,
  )
}

function controls(overrides: Partial<PlaceDraftControls> = {}): PlaceDraftControls {
  return {
    draft: null,
    saving: false,
    error: null,
    ask: vi.fn(),
    cancel: vi.fn(),
    start: vi.fn(),
    pick: vi.fn(),
    placeAt: vi.fn(),
    startEdit: vi.fn(),
    move: vi.fn(),
    goTo: vi.fn(),
    edit: vi.fn(),
    save: vi.fn(),
    ...overrides,
  }
}

function renderForm(fields: Partial<DraftFields>, overrides: Partial<PlaceDraftControls> = {}) {
  const draftControls = controls(overrides)
  const draft = {
    step: 'form' as const,
    position: { longitude: 2.34, latitude: 48.86 },
    fields: { ...EMPTY_FIELDS, ...fields },
  }
  renderWith(userWith('active'), <PlaceDraftPanel draft={draft} controls={draftControls} />)
  return draftControls
}

describe('PlaceAskCard', () => {
  it('offers an active account to add a place, or not', () => {
    const onAdd = vi.fn()
    const onClose = vi.fn()
    renderWith(
      userWith('active'),
      <PlaceAskCard point={{ x: 100, y: 300 }} position={PARIS} onAdd={onAdd} onClose={onClose} />,
    )

    expect(screen.getByRole('dialog', { name: 'Add a place here?' })).toHaveTextContent('48.8606° N · 2.3376° E')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.click(screen.getByRole('button', { name: 'No' }))

    expect(onAdd).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('invites a visitor to log in', () => {
    renderWith(
      { status: 'anonymous' },
      <PlaceAskCard point={{ x: 100, y: 300 }} position={PARIS} onAdd={vi.fn()} onClose={vi.fn()} />,
    )

    expect(screen.getByText('Log in to save your places')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument()
  })

  it('tells a pending account why it cannot add a place', () => {
    renderWith(
      userWith('pending'),
      <PlaceAskCard point={{ x: 100, y: 300 }} position={PARIS} onAdd={vi.fn()} onClose={vi.fn()} />,
    )

    expect(screen.getByText('An admin must approve your account before you can keep places.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument()
  })
})

describe('PlaceDraftPanel', () => {
  it('says what is missing until the name and the category are there', () => {
    renderForm({})

    expect(screen.getByText('The name and the category are missing.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add the place' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByLabelText('Name')).toHaveFocus()
  })

  it('passes what is typed and chosen on', () => {
    const draftControls = renderForm({ name: 'Louvre' })

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Louvre museum' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sight' }))
    fireEvent.click(screen.getByRole('button', { name: 'Must-do' }))

    expect(draftControls.edit).toHaveBeenCalledWith({ name: 'Louvre museum' })
    expect(draftControls.edit).toHaveBeenCalledWith({ category: 'visit' })
    expect(draftControls.edit).toHaveBeenCalledWith({ mustDo: true })
    expect(screen.getByText('Choose a category.')).toBeInTheDocument()
  })

  it('saves a complete place, and goes back to its position or drops it', () => {
    const draftControls = renderForm({ name: 'Louvre', category: 'visit' })

    fireEvent.click(screen.getByRole('button', { name: 'Add the place' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(draftControls.save).toHaveBeenCalledOnce()
    expect(draftControls.goTo).toHaveBeenCalledWith('position')
    expect(draftControls.cancel).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Sight' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says why the place was not saved', () => {
    renderForm({ name: 'Louvre', category: 'visit' }, { error: 'failed' })

    expect(screen.getByRole('alert')).toHaveTextContent('Not saved. Try again.')
  })

  it('changes a place: its form says so, and offers to move its pin', () => {
    const draftControls = controls()
    const louvre = {
      id: 'p1',
      country: 'FR',
      name: 'Louvre',
      category: 'visit' as const,
      mustDo: false,
      visited: false,
      longitude: 2.34,
      latitude: 48.86,
      createdAt: '',
      updatedAt: '',
    }
    const draft = {
      step: 'form' as const,
      position: { longitude: 2.34, latitude: 48.86 },
      fields: { name: 'Louvre', category: 'visit' as const, mustDo: false },
      editing: louvre,
    }
    renderWith(userWith('active'), <PlaceDraftPanel draft={draft} controls={draftControls} />)

    expect(screen.getByText('Edit the place')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Louvre')
    fireEvent.click(screen.getByRole('button', { name: 'Move the pin' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(draftControls.goTo).toHaveBeenCalledWith('position')
    expect(draftControls.cancel).toHaveBeenCalledOnce()
    expect(draftControls.save).toHaveBeenCalledOnce()
  })
})
