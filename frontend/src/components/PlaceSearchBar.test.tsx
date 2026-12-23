import { act, fireEvent, render, screen } from '@testing-library/react'
import type { Polygon } from 'geojson'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthState } from '../hooks/authContext.ts'
import type { PlacesState } from '../hooks/usePlaces.ts'
import type { AccountStatus } from '../models/auth.ts'
import type { FoundPlace, Place } from '../models/place.ts'
import { stubFetch } from '../test/fetch.ts'
import { PlaceSearchBar } from './PlaceSearchBar.tsx'

// France, roughly: Geneva lies outside.
const FRANCE: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-5, 42],
      [6, 42],
      [6, 51],
      [-5, 51],
      [-5, 42],
    ],
  ],
}
const PARIS = { longitude: 2.35, latitude: 48.86 }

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
    paymentMethods: [],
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
  const handlers = {
    onChoose: vi.fn(),
    onChooseFound: vi.fn(),
    onChooseAbroad: vi.fn(),
    onPick: vi.fn(),
    onOpenChange: vi.fn(),
  }
  render(
    <AuthContext
      value={{
        state: auth,
        notice: null,
        signedIn: () => {},
        refreshed: () => {},
        expireAdminVerification: () => {},
        signOut: () => Promise.resolve(),
        accountDeleted: () => {},
      }}
    >
      <MemoryRouter initialEntries={['/countries/FR']}>
        <PlaceSearchBar places={places} borders={FRANCE} center={() => PARIS} {...handlers} />
      </MemoryRouter>
    </AuthContext>,
  )
  return { ...handlers, field: screen.getByRole('combobox', { name: 'Search for a place' }) }
}

describe('PlaceSearchBar', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('says how to search, and always offers to place a point', () => {
    const { field, onOpenChange } = renderBar()

    fireEvent.focus(field)

    expect(onOpenChange).toHaveBeenCalledWith(true)
    expect(screen.getByText('Type the name of a place or an address, or paste a Google Maps link.')).toBeInTheDocument()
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

  it('says when none of the places matches, too short a query to search online', () => {
    const { field } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'zz' } })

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

  it('searches new places online once typing pauses, and offers those of the country', async () => {
    vi.useFakeTimers()
    const louvre: FoundPlace = {
      name: 'Louvre Lens',
      address: 'Rue Paul Bert, Lens',
      category: 'visit',
      country: 'FR',
      longitude: 2.8,
      latitude: 50.43,
    }
    const geneva: FoundPlace = { name: 'Louvre Café', country: 'CH', longitude: 6.14, latitude: 46.2 }
    const fetchMock = stubFetch(Response.json([louvre, geneva]))
    const { field, onChooseFound } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'louvr' } })
    fireEvent.change(field, { target: { value: 'louvre' } })
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(300))

    // One search, for the last letter, near the map's center.
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/places/search?q=louvre&lat=48.86&lon=2.35&lang=en')
    expect(screen.getByText('Add a new place')).toBeInTheDocument()
    expect(screen.getByText('In other countries')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Louvre Café/ })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByRole('option', { name: /Louvre Lens/ }))
    expect(onChooseFound).toHaveBeenCalledWith(louvre)
  })

  it('says when the search is not answering, and still offers to place a point', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubFetch(Response.json({ code: 'search_unavailable', message: '' }, { status: 503 }))
    const { field } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'louvre' } })
    await act(() => vi.advanceTimersByTimeAsync(300))

    expect(screen.getByText(/The place search is not answering for now/)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Place a point on the map myself/ })).toBeInTheDocument()
  })

  it('does not search online for a visitor', () => {
    const fetchMock = stubFetch(Response.json([]))
    const { field } = renderBar({ kind: 'locked' }, { status: 'anonymous' })
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'louvre' } })

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reads a pasted Google Maps link and offers its place alone', async () => {
    vi.useFakeTimers()
    const linked = { name: 'Sainte-Chapelle', latitude: 48.855, longitude: 2.345, category: 'visit', country: 'FR' }
    const fetchMock = stubFetch(Response.json(linked))
    const { field, onChooseFound } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'Sainte-Chapelle https://maps.app.goo.gl/AbC123' } })
    expect(screen.getByText('Reading the link…')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(300))

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/places/google-link?url=Sainte-Chapelle+https%3A%2F%2Fmaps.app.goo.gl%2FAbC123&lang=en',
    )
    expect(screen.getByText('Google Maps link recognized')).toBeInTheDocument()
    expect(screen.queryByText('In my places')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /Sainte-Chapelle/ }))
    expect(onChooseFound).toHaveBeenCalledWith({ ...linked, address: undefined })
  })

  it('offers the saved place a link leads to, rather than a new one', async () => {
    vi.useFakeTimers()
    stubFetch(Response.json({ name: 'Musée du Louvre', latitude: 48.8601, longitude: 2.3401 }))
    const { field, onChoose } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'https://maps.app.goo.gl/AbC123' } })
    await act(() => vi.advanceTimersByTimeAsync(300))

    expect(screen.getByText('Already in your places.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /Musée du Louvre/ }))
    expect(onChoose).toHaveBeenCalledWith(place('Musée du Louvre'))
  })

  it('says when a link has no precise place', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubFetch(Response.json({ code: 'not_a_place', message: '' }, { status: 422 }))
    const { field } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'https://www.google.com/maps/dir/Paris/Lyon' } })
    await act(() => vi.advanceTimersByTimeAsync(300))

    expect(screen.getByText(/This link has no precise place/)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Place a point on the map myself/ })).toBeInTheDocument()
  })

  it('tells a link to another site at once, without asking', () => {
    const fetchMock = stubFetch(Response.json([]))
    const { field } = renderBar()
    fireEvent.focus(field)

    fireEvent.change(field, { target: { value: 'https://www.tripadvisor.fr/Attraction-Louvre' } })

    expect(screen.getByText("This isn't a Google Maps link.")).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('opens the country of a place found abroad, once confirmed', async () => {
    vi.useFakeTimers()
    const geneva: FoundPlace = { name: 'Louvre Café', country: 'CH', longitude: 6.14, latitude: 46.2 }
    stubFetch(Response.json([geneva]))
    const { field, onChooseAbroad, onChooseFound } = renderBar()
    fireEvent.focus(field)
    fireEvent.change(field, { target: { value: 'louvre' } })
    await act(() => vi.advanceTimersByTimeAsync(300))

    fireEvent.click(screen.getByRole('option', { name: /Louvre Café/ }))
    expect(screen.getByText('This place is in another country')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('This place is in another country')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /Louvre Café/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Open its map' }))

    expect(onChooseAbroad).toHaveBeenCalledWith(geneva)
    expect(onChooseFound).not.toHaveBeenCalled()
  })
})
