import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Place, TimeRange } from '../models/place.ts'
import { PlaceDetails } from './PlaceDetails.tsx'

const LOUVRE: Place = {
  id: 'p1',
  country: 'FR',
  name: 'Louvre',
  category: 'visit',
  latitude: 48.86,
  longitude: 2.34,
  mustDo: true,
  visited: false,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
}

const nineToSix: TimeRange[] = [{ opens: '09:00', closes: '18:00' }]
// Closed on Tuesday, like the Louvre.
const WEEK = { days: [nineToSix, [], nineToSix, nineToSix, nineToSix, nineToSix, nineToSix] }

describe('PlaceDetails', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // A Monday at 10:00 in Paris.
    vi.setSystemTime(new Date('2026-12-14T10:00:00+01:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows nothing for a place without details', () => {
    const { container } = render(<PlaceDetails place={LOUVRE} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows the price, the website and the notes', () => {
    render(
      <PlaceDetails
        place={{
          ...LOUVRE,
          priceCents: 2200,
          priceCurrency: 'EUR',
          website: 'https://www.louvre.fr/visit',
          notes: 'Book a slot.\nFree on Friday evenings.',
        }}
      />,
    )

    expect(screen.getByText('€22')).toBeInTheDocument()
    expect(screen.getByText('per person')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'louvre.fr' })
    expect(link).toHaveAttribute('href', 'https://www.louvre.fr/visit')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText(/Book a slot\./)).toBeInTheDocument()
  })

  it('says free for a price of 0, and never shows a script for a website', () => {
    render(<PlaceDetails place={{ ...LOUVRE, priceCents: 0, priceCurrency: 'EUR', website: 'javascript:alert(1)' }} />)

    expect(screen.getByText('Free')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it("tells whether it is open in the place's own time, with the week below", () => {
    render(<PlaceDetails place={{ ...LOUVRE, hours: WEEK, hoursStatus: 'found', timeZone: 'Europe/Paris' }} />)

    expect(screen.getByText('Open')).toBeInTheDocument()
    expect(screen.getByText(/closes at 6:00/)).toBeInTheDocument()
    expect(screen.getByText('The whole week')).toBeInTheDocument()
    expect(screen.getByText('Tuesday').nextSibling).toHaveTextContent('Closed')
    expect(screen.getByText('From OpenStreetMap')).toBeInTheDocument()
  })

  it('tells when a closed place opens again, and hours set by hand', () => {
    // Tuesday in Paris: closed all day.
    vi.setSystemTime(new Date('2026-12-15T10:00:00+01:00'))

    render(<PlaceDetails place={{ ...LOUVRE, hours: WEEK, hoursStatus: 'manual', timeZone: 'Europe/Paris' }} />)

    expect(screen.getByText(/opens tomorrow at 9:00/).parentElement).toHaveTextContent(/^Closed · opens tomorrow/)
    expect(screen.getByText('Set by you')).toBeInTheDocument()
  })

  it('says when the hours could not be read, and shows no line when there are none', () => {
    const { rerender } = render(<PlaceDetails place={{ ...LOUVRE, hoursStatus: 'unreadable' }} />)
    expect(screen.getByText(/too complex to read/)).toBeInTheDocument()

    rerender(<PlaceDetails place={{ ...LOUVRE, hoursStatus: 'missing' }} />)
    expect(screen.queryByRole('img', { name: 'Hours' })).not.toBeInTheDocument()
  })
})
