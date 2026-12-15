import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthState } from '../hooks/authContext.ts'
import type { PlacesState } from '../hooks/usePlaces.ts'
import type { AccountStatus } from '../models/auth.ts'
import type { Place } from '../models/place.ts'
import { PlaceSearchBar } from './PlaceSearchBar.tsx'

function userWith(status: AccountStatus): AuthState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Bob', email: 'bob@example.com', status, role: 'user' },
  }
}

function place(name: string, fields: Partial<Place> = {}): Place {
  return {
    id: `id-${name}`,
    country: 'FR',
    name,
    category: 'visit',
    latitude: 48.86,
    longitude: 2.34,
    mustDo: false,
    visited: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...fields,
  }
}

const READY: PlacesState = {
  kind: 'ready',
  places: [place('Musée du Louvre'), place('Église Saint-Eustache', { mustDo: true }), place('Le Comptoir')],
}

function renderBar(places: PlacesState = READY, auth: AuthState = userWith('active')) {
  const handlers = { onChoose: vi.fn(), onPick: vi.fn(), onOpenChange: vi.fn() }
  render(
    <AuthContext
      value={{
        state: auth,
        notice: null,
        signedIn: () => {},
        refreshed: () => {},
        expireAdminVerification: () => {},
        signOut: () => Promise.resolve(),
      }}
    >
      <MemoryRouter initialEntries={['/countries/FR']}>
        <PlaceSearchBar places={places} {...handlers} />
      </MemoryRouter>
    </AuthContext>,
  )
  return { ...handlers, field: screen.getByRole('combobox', { name: 'Search my places' }) }
}

describe('PlaceSearchBar', () => {
  it('says how to search, and always offers to place a point', () => {
    const { field, onOpenChange } = renderBar()

    fireEvent.focus(field)

    expect(onOpenChange).toHaveBeenCalledWith(true)
    expect(screen.getByText('Type the name of one of your places.')).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.getByRole('option')).toHaveTextContent('Place a point on the map myself')
  })

  it('finds a place typed without its accents, and chooses it', () => {
    const { field, onChoose } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'eglise' } })
    fireEvent.click(screen.getByRole('option', { name: /Église Saint-Eustache/ }))

    expect(onChoose).toHaveBeenCalledWith(READY.kind === 'ready' ? READY.places[1] : null)
    expect(field).toHaveValue('')
  })

  it('says when none of the places matches', () => {
    const { field } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'tour eiffel' } })

    expect(screen.getByText('None of your places matches.')).toBeInTheDocument()
  })

  it('goes through the list with the arrow keys and chooses with Enter', () => {
    const { field, onPick } = renderBar()
    fireEvent.focus(field)
    fireEvent.change(field, { target: { value: 'le' } })

    fireEvent.keyDown(field, { key: 'ArrowUp' })

    expect(field).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option').at(-1)?.id)
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledOnce()
  })

  it('closes the list with Escape, without leaving the page', () => {
    const { field } = renderBar()
    fireEvent.focus(field)

    // false: its default prevented, which keeps CountryPage from going back to the globe.
    expect(fireEvent.keyDown(field, { key: 'Escape' })).toBe(false)
    expect(field).toHaveAttribute('aria-expanded', 'false')
  })

  it('invites a visitor to log in', () => {
    const { field } = renderBar({ kind: 'locked' }, { status: 'anonymous' })

    fireEvent.focus(field)

    expect(screen.getByText('Log in to save your places')).toBeInTheDocument()
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
  })

  it('tells a pending account why it cannot search its places', () => {
    const { field } = renderBar({ kind: 'locked' }, userWith('pending'))

    fireEvent.focus(field)

    expect(screen.getByText('An admin must approve your account before you can keep places.')).toBeInTheDocument()
  })
})
