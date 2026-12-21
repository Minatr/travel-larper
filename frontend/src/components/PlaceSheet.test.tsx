import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PlaceSheetControls } from '../hooks/usePlaceSheet.ts'
import type { Place } from '../models/place.ts'
import { PlaceSheet, PlaceSheetHeader } from './PlaceSheet.tsx'

const LOUVRE: Place = {
  id: 'p1',
  country: 'FR',
  name: 'Louvre',
  category: 'visit',
  latitude: 48.86,
  longitude: 2.34,
  mustDo: true,
  visited: false,
  paymentMethods: [],
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
}

function renderSheet(overrides: Partial<PlaceSheetControls> = {}) {
  const sheet: PlaceSheetControls = {
    selected: LOUVRE,
    select: vi.fn(),
    close: vi.fn(),
    toggle: vi.fn(),
    remove: vi.fn(),
    removing: false,
    error: null,
    lookup: null,
    lookUpHours: vi.fn(),
    ...overrides,
  }
  const onEdit = vi.fn()
  render(
    <>
      <PlaceSheetHeader place={LOUVRE} sheet={sheet} />
      <PlaceSheet place={LOUVRE} sheet={sheet} onEdit={onEdit} />
    </>,
  )
  return { ...sheet, onEdit }
}

const SHEET: PlaceSheetControls = {
  selected: LOUVRE,
  select: () => {},
  close: () => {},
  toggle: () => {},
  remove: () => {},
  removing: false,
  error: null,
  lookup: null,
  lookUpHours: () => {},
}

describe('PlaceSheet', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('leads to the place in Google Maps, in a new tab', () => {
    renderSheet()

    const way = screen.getByRole('link', { name: 'Go there' })
    expect(way).toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=48.86,2.34')
    expect(way).toHaveAttribute('target', '_blank')
  })

  it('opens the kinds of places to look for around it, each its own search in Google Maps', async () => {
    renderSheet()
    const explore = screen.getByRole('button', { name: 'Explore around' })
    expect(screen.queryByRole('link', { name: 'Restaurants' })).not.toBeInTheDocument()

    fireEvent.click(explore)

    await screen.findByRole('list', { name: 'Kinds of places to look for around, in Google Maps' })
    expect(explore).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Each one opens Google Maps, searching around Louvre.')).toBeInTheDocument()
    const kinds = screen.getByRole('list', { name: 'Kinds of places to look for around, in Google Maps' })
    expect(within(kinds).getAllByRole('listitem')).toHaveLength(8)
    expect(screen.getByRole('link', { name: 'ATMs' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/ATMs/@48.86,2.34,15z',
    )
    fireEvent.click(explore)
    await waitFor(() => expect(screen.queryByRole('link', { name: 'ATMs' })).not.toBeInTheDocument())
  })

  it('shows the place, and ticks "must-do" and "visited"', () => {
    const sheet = renderSheet()

    expect(screen.getByRole('heading', { name: 'Louvre' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Sight' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Must-do' }))
    fireEvent.click(screen.getByRole('button', { name: 'Visited' }))
    fireEvent.click(screen.getByRole('button', { name: 'My places' }))

    expect(sheet.toggle).toHaveBeenCalledWith('mustDo')
    expect(sheet.toggle).toHaveBeenCalledWith('visited')
    expect(sheet.close).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(sheet.onEdit).toHaveBeenCalledWith(LOUVRE)
  })

  it('asks before deleting the place, and can keep it', () => {
    const sheet = renderSheet()

    fireEvent.click(screen.getByRole('button', { name: 'Delete the place' }))
    expect(screen.getByText('Delete “Louvre”?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
    expect(sheet.remove).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Delete the place' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(sheet.remove).toHaveBeenCalledOnce()
  })

  it('says when a change is not saved', () => {
    renderSheet({ error: 'save' })

    expect(screen.getByRole('alert')).toHaveTextContent('Not saved. Try again.')
  })

  it('shows the address, and copies it', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const place = { ...LOUVRE, address: 'Rue de Rivoli, Paris', city: 'Paris' }
    render(<PlaceSheetHeader place={place} sheet={{ ...SHEET, selected: place }} />)

    expect(screen.getByText('Rue de Rivoli, Paris')).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy the address' }))
      await Promise.resolve()
    })

    expect(writeText).toHaveBeenCalledWith('Rue de Rivoli, Paris')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })

  it('shows no address when none is known', () => {
    renderSheet()

    expect(screen.queryByRole('button', { name: 'Copy the address' })).not.toBeInTheDocument()
  })
})
