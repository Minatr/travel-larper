import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HoursLookupState } from '../hooks/useHoursLookup.ts'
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
  paymentMethods: [],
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
    expect(screen.getByText('/ person')).toBeInTheDocument()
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

  it('shows the means of payment under the price, alone when no price is known, and the phone to call', () => {
    const { rerender } = render(
      <PlaceDetails place={{ ...LOUVRE, priceCents: 2200, priceCurrency: 'EUR', paymentMethods: ['card', 'cash'] }} />,
    )
    expect(screen.getByRole('list', { name: 'Payment' })).toHaveTextContent('CardCash')

    rerender(<PlaceDetails place={{ ...LOUVRE, paymentMethods: ['cash'], phone: '+33 1 40 20 53 17' }} />)
    expect(screen.getByRole('list', { name: 'Payment' })).toHaveTextContent('Cash')
    expect(screen.getByRole('link', { name: '+33 1 40 20 53 17' })).toHaveAttribute('href', 'tel:+33140205317')
  })

  it('shows the season of today, when the next starts, and the week of each season', () => {
    const afternoons = [{ opens: '14:00', closes: '18:00' }]
    const winter = [[], afternoons, afternoons, afternoons, afternoons, afternoons, afternoons]
    const summer = [[], afternoons, afternoons, afternoons, afternoons, [{ opens: '10:00', closes: '12:00' }], []]
    render(
      <PlaceDetails
        place={{
          ...LOUVRE,
          hoursStatus: 'found',
          timeZone: 'Europe/Paris',
          hours: {
            seasons: [
              { fromMonth: 10, toMonth: 5, days: winter },
              { fromMonth: 6, toMonth: 9, days: summer },
            ],
          },
        }}
      />,
    )

    // A Monday in December: closed, the winter season.
    expect(screen.getByText(/opens tomorrow at 2:00/)).toBeInTheDocument()
    expect(screen.getByText('Season October – May · new hours in June')).toBeInTheDocument()
    expect(screen.getByText('Saturday').nextSibling).toHaveTextContent('2:00 PM–6:00 PM')
    fireEvent.click(screen.getByRole('button', { name: 'Jun – Sep' }))
    expect(screen.getByRole('button', { name: 'Jun – Sep' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Saturday').nextSibling).toHaveTextContent('10:00 AM–12:00 PM')
  })

  it("tells when OpenStreetMap's hours were last checked", () => {
    render(
      <PlaceDetails
        place={{ ...LOUVRE, hours: WEEK, hoursStatus: 'found', timeZone: 'Europe/Paris', hoursCheckedOn: '2026-10-02' }}
      />,
    )

    expect(screen.getByText(/From OpenStreetMap · checked in October 2026/)).toBeInTheDocument()
  })

  describe('with the lookup of the hours', () => {
    function lookupWith(lookup: HoursLookupState | null = null) {
      return { lookup, lookUpHours: vi.fn() }
    }

    it('offers to look up hours never looked up, and again after a failure', () => {
      const sheet = lookupWith()
      const { rerender } = render(<PlaceDetails place={LOUVRE} sheet={sheet} />)
      fireEvent.click(screen.getByRole('button', { name: 'Look up the opening hours' }))
      expect(sheet.lookUpHours).toHaveBeenCalledWith(LOUVRE)

      rerender(<PlaceDetails place={LOUVRE} sheet={lookupWith('looking')} />)
      expect(screen.getByRole('status')).toHaveTextContent('Looking up the opening hours')

      const failed = lookupWith('failed')
      rerender(<PlaceDetails place={LOUVRE} sheet={failed} />)
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(failed.lookUpHours).toHaveBeenCalledWith(LOUVRE)
    })

    it('says once looked up that OpenStreetMap knows none', () => {
      render(<PlaceDetails place={{ ...LOUVRE, hoursStatus: 'missing' }} sheet={lookupWith('none')} />)

      expect(screen.getByText('No opening hours on OpenStreetMap.')).toBeInTheDocument()
    })
  })
})
