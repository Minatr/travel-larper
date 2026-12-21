import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthState } from '../hooks/authContext.ts'
import type { PlaceDraftControls } from '../hooks/usePlaceDraft.ts'
import { EMPTY_FIELDS, fieldsOf, type DraftFields } from '../lib/placeDraft.ts'
import type { AccountStatus } from '../models/auth.ts'
import type { OsmInfo, Place } from '../models/place.ts'
import { stubFetch } from '../test/fetch.ts'
import { PlaceAskCard, PlacePositionCard } from './PlaceDraftCards.tsx'
import { PlaceDraftPanel } from './PlaceDraftPanel.tsx'

const PARIS = { longitude: 2.3376, latitude: 48.8606 }
const NO_ADDRESS = { kind: 'none' } as const
const LOUVRE: Place = {
  id: 'p1',
  country: 'FR',
  name: 'Louvre',
  category: 'visit',
  mustDo: false,
  visited: false,
  paymentMethods: [],
  longitude: 2.34,
  latitude: 48.86,
  createdAt: '',
  updatedAt: '',
}

function userWith(status: AccountStatus): AuthState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Bob', email: 'bob@example.com', status, role: 'user' },
  }
}

// The form asks for the country's fact sheet, for the currency of a price.
const FRANCE_INFO = { code: 'FR', currencies: ['EUR'], languages: [], summary: null }

afterEach(() => {
  vi.unstubAllGlobals()
})

// The country's fact sheet, and what OpenStreetMap tells of the place when `osmInfo` is given.
function renderWith(auth: AuthState, children: ReactNode, osmInfo?: OsmInfo) {
  const fetchMock = stubFetch(Response.json(FRANCE_INFO))
  if (osmInfo !== undefined) {
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(Response.json(url.startsWith('/api/places/osm-info') ? osmInfo : FRANCE_INFO)),
    )
  }
  return render(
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
    discarding: false,
    discard: vi.fn(),
    keepEditing: vi.fn(),
    start: vi.fn(),
    pick: vi.fn(),
    placeAt: vi.fn(),
    startEdit: vi.fn(),
    startFound: vi.fn(),
    follow: vi.fn(),
    move: vi.fn(),
    goTo: vi.fn(),
    edit: vi.fn(),
    save: vi.fn(),
    ...overrides,
  }
}

function renderForm(
  fields: Partial<DraftFields>,
  overrides: Partial<PlaceDraftControls> = {},
  places: Place[] = [],
  onOpenPlace = vi.fn(),
) {
  const draftControls = controls(overrides)
  const draft = {
    step: 'form' as const,
    position: { longitude: 2.34, latitude: 48.86 },
    fields: { ...EMPTY_FIELDS, ...fields },
  }
  renderWith(
    userWith('active'),
    <PlaceDraftPanel
      country="FR"
      draft={draft}
      controls={draftControls}
      places={places}
      address={NO_ADDRESS}
      onOpenPlace={onOpenPlace}
    />,
  )
  return draftControls
}

describe('PlaceAskCard', () => {
  it('offers an active account to add a place, or not', () => {
    const onAdd = vi.fn()
    const onClose = vi.fn()
    renderWith(
      userWith('active'),
      <PlaceAskCard
        point={{ x: 100, y: 300 }}
        position={PARIS}
        onAdd={onAdd}
        onOpenNeighbor={vi.fn()}
        onClose={onClose}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Add a place here?' })).toHaveTextContent('48.8606° N · 2.3376° E')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.click(screen.getByRole('button', { name: 'No' }))

    expect(onAdd).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('offers the map of the neighbor whose land holds the point, rather than to add it here', () => {
    const onOpenNeighbor = vi.fn()
    renderWith(
      userWith('active'),
      <PlaceAskCard
        point={{ x: 100, y: 300 }}
        position={PARIS}
        neighbor="ES"
        onAdd={vi.fn()}
        onOpenNeighbor={onOpenNeighbor}
        onClose={vi.fn()}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'This point is in another country: Spain' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open its map' }))

    expect(onOpenNeighbor).toHaveBeenCalledWith('ES')
  })

  it('invites a visitor to log in', () => {
    renderWith(
      { status: 'anonymous' },
      <PlaceAskCard
        point={{ x: 100, y: 300 }}
        position={PARIS}
        onAdd={vi.fn()}
        onOpenNeighbor={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    expect(screen.getByText('Log in to save your places')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument()
  })

  it('tells a pending account why it cannot add a place', () => {
    renderWith(
      userWith('pending'),
      <PlaceAskCard
        point={{ x: 100, y: 300 }}
        position={PARIS}
        onAdd={vi.fn()}
        onOpenNeighbor={vi.fn()}
        onClose={vi.fn()}
      />,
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

  it('leaves a name already known without the focus on a touch screen, to keep the keyboard closed', () => {
    renderForm({ name: 'Louvre' })

    // jsdom answers no to every media query: a touch screen.
    expect(screen.getByLabelText('Name')).not.toHaveFocus()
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
    const draft = {
      step: 'form' as const,
      position: { longitude: 2.34, latitude: 48.86 },
      fields: { ...EMPTY_FIELDS, name: 'Louvre', category: 'visit' as const, mustDo: false },
      editing: LOUVRE,
    }
    renderWith(
      userWith('active'),
      <PlaceDraftPanel
        country="FR"
        draft={draft}
        controls={draftControls}
        places={[LOUVRE]}
        address={NO_ADDRESS}
        onOpenPlace={vi.fn()}
      />,
    )

    expect(screen.getByText('Edit the place')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Louvre')
    fireEvent.click(screen.getByRole('button', { name: 'Move the pin' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(draftControls.goTo).toHaveBeenCalledWith('position')
    expect(draftControls.cancel).toHaveBeenCalledOnce()
    expect(draftControls.save).toHaveBeenCalledOnce()
  })

  it('asks before dropping what is typed', () => {
    const draftControls = renderForm({ name: 'Louvre' }, { discarding: true })

    expect(screen.getByRole('group', { name: 'Discard this place?' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add the place' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(draftControls.keepEditing).toHaveBeenCalledOnce()
    expect(draftControls.discard).toHaveBeenCalledOnce()
  })

  it('warns about a place of the same name nearby, then adds it anyway or opens the other', () => {
    const onOpenPlace = vi.fn()
    const draftControls = renderForm({ name: 'louvre ', category: 'visit' }, {}, [LOUVRE], onOpenPlace)

    fireEvent.click(screen.getByRole('button', { name: 'Add the place' }))
    expect(draftControls.save).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'You already have “Louvre” here' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add anyway' }))
    expect(draftControls.save).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    expect(draftControls.discard).toHaveBeenCalledOnce()
    expect(onOpenPlace).toHaveBeenCalledWith(LOUVRE)
  })
})

describe('PlacePositionCard', () => {
  it('lets a point in the country be confirmed', () => {
    const onConfirm = vi.fn()
    renderWith(
      userWith('active'),
      <PlacePositionCard address={NO_ADDRESS} area={{ kind: 'inside' }} onCancel={vi.fn()} onConfirm={onConfirm} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Confirm the position' }))

    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('refuses a point in another country, and offers to open its map', () => {
    const onConfirm = vi.fn()
    const onOpenNeighbor = vi.fn()
    renderWith(
      userWith('active'),
      <PlacePositionCard
        address={NO_ADDRESS}
        area={{ kind: 'otherCountry', code: 'CH' }}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
        onOpenNeighbor={onOpenNeighbor}
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('This point is in another countrySwitzerlandOpen its map')
    expect(screen.queryByRole('button', { name: 'Confirm the position' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open its map' }))

    expect(onConfirm).not.toHaveBeenCalled()
    expect(onOpenNeighbor).toHaveBeenCalledWith('CH')
  })

  it('does not offer the map of another country to a place being changed', () => {
    renderWith(
      userWith('active'),
      <PlacePositionCard
        address={NO_ADDRESS}
        area={{ kind: 'otherCountry', code: 'CH' }}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('This point is in another countrySwitzerland')
    expect(screen.queryByRole('button', { name: 'Open its map' })).not.toBeInTheDocument()
  })

  it('refuses a point at sea too far from the country', () => {
    const onConfirm = vi.fn()
    renderWith(
      userWith('active'),
      <PlacePositionCard address={NO_ADDRESS} area={{ kind: 'tooFar' }} onCancel={vi.fn()} onConfirm={onConfirm} />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('This point is too far from the country')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm the position' }))

    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('recalls the address under the pin', () => {
    renderWith(
      userWith('active'),
      <PlacePositionCard
        address={{ kind: 'found', label: 'Rue de Rivoli, Paris', city: 'Paris' }}
        area={{ kind: 'inside' }}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )

    expect(screen.getByText('Near: Rue de Rivoli, Paris')).toBeInTheDocument()
  })
})

describe('PlaceDraftPanel, a place found by the search', () => {
  it('says the category is guessed, until another one is chosen', () => {
    const found = { ...EMPTY_FIELDS, name: 'Musée du Louvre', category: 'visit' as const, mustDo: false }
    const draft = { step: 'form' as const, position: PARIS, fields: found, found }
    const { rerender } = renderWith(
      userWith('active'),
      <PlaceDraftPanel
        country="FR"
        draft={draft}
        controls={controls()}
        places={[]}
        address={NO_ADDRESS}
        onOpenPlace={vi.fn()}
      />,
    )
    expect(screen.getByText(/guessed from OpenStreetMap/)).toBeInTheDocument()

    rerender(
      <PlaceDraftPanel
        country="FR"
        draft={{ ...draft, fields: { ...found, category: 'food' } }}
        controls={controls()}
        places={[]}
        address={NO_ADDRESS}
        onOpenPlace={vi.fn()}
      />,
    )
    expect(screen.queryByText(/guessed from OpenStreetMap/)).not.toBeInTheDocument()
  })
})

describe('PlaceDraftPanel, the details', () => {
  it('shows them as optional, and gives the price the currency of the country', async () => {
    const draft = renderForm({ name: 'Louvre', category: 'visit' })

    expect(screen.getByLabelText('Website · optional')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Price per person/), { target: { value: '22' } })

    expect(draft.edit).toHaveBeenCalledWith({ price: '22' })
    await waitFor(() => expect(draft.edit).toHaveBeenCalledWith({ currency: 'EUR' }))
    expect(screen.getByText('Looked up on OpenStreetMap once the place is added.')).toBeInTheDocument()
  })

  it("shows a place's own", () => {
    const place = { ...LOUVRE, notes: 'Book ahead' }
    renderWith(
      userWith('active'),
      <PlaceDraftPanel
        country="FR"
        draft={{ step: 'form', position: PARIS, fields: { ...EMPTY_FIELDS, ...fieldsOf(place) }, editing: place }}
        controls={controls()}
        places={[]}
        address={NO_ADDRESS}
        onOpenPlace={vi.fn()}
      />,
    )

    expect(screen.getByLabelText(/Notes/)).toHaveValue('Book ahead')
    // Not for a place being changed: its hours are looked up already.
    expect(screen.queryByText(/looked up on OpenStreetMap/)).not.toBeInTheDocument()
  })

  it('does not save a price that is not an amount, and says why', () => {
    const draft = renderForm({ name: 'Louvre', category: 'visit', price: '12 euros', currency: 'EUR' })

    fireEvent.click(screen.getByRole('button', { name: 'Add the place' }))

    expect(draft.save).not.toHaveBeenCalled()
    expect(screen.getByText('An amount, like 12.50, with its currency.')).toBeInTheDocument()
  })

  it("lists the country's currencies first, and takes the one chosen", async () => {
    // jsdom lacks what Radix's list calls once open.
    Element.prototype.scrollIntoView = vi.fn()
    Element.prototype.hasPointerCapture = () => false
    const draft = renderForm({ name: 'Louvre', category: 'visit', currency: 'EUR' })

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Currency' }), { key: 'Enter' })
    const listbox = await screen.findByRole('listbox')
    expect(within(listbox).getAllByRole('option')[0]).toHaveTextContent('EUR')
    fireEvent.click(within(listbox).getByRole('option', { name: /^JPY/ }))

    expect(draft.edit).toHaveBeenCalledWith({ currency: 'JPY' })
  })

  describe('what OpenStreetMap knows', () => {
    const ORSAY_INFO: OsmInfo = {
      website: 'https://www.musee-orsay.fr/fr',
      phone: '+33 1 40 49 48 14',
      paymentMethods: ['card', 'cash'],
    }

    function renderFound(fields: Partial<DraftFields> = {}) {
      const draftControls = controls()
      const draft = {
        step: 'form' as const,
        position: { longitude: 2.3266, latitude: 48.86 },
        fields: { ...EMPTY_FIELDS, name: "Musée d'Orsay", category: 'visit' as const, ...fields },
        osmRef: 'way/63178753',
      }
      renderWith(
        userWith('active'),
        <PlaceDraftPanel
          country="FR"
          draft={draft}
          controls={draftControls}
          places={[]}
          address={NO_ADDRESS}
          onOpenPlace={vi.fn()}
        />,
        ORSAY_INFO,
      )
      return draftControls
    }

    it('offers it above the details, and fills the empty fields in one tap', async () => {
      const draftControls = renderFound({ phone: '01 02 03 04 05' })

      const offer = await screen.findByRole('region', { name: 'Found on OpenStreetMap' })
      expect(fetch).toHaveBeenCalledWith('/api/places/osm-info?osmRef=way%2F63178753', expect.anything())
      expect(within(offer).getByRole('link', { name: 'musee-orsay.fr' })).toHaveAttribute(
        'href',
        'https://www.musee-orsay.fr/fr',
      )
      // The phone typed stays: only the empty fields are offered.
      expect(within(offer).queryByText('+33 1 40 49 48 14')).not.toBeInTheDocument()
      expect(within(offer).getByText('Card, Cash')).toBeInTheDocument()
      fireEvent.click(within(offer).getByRole('button', { name: 'Use all' }))

      expect(draftControls.edit).toHaveBeenCalledWith({
        website: 'https://www.musee-orsay.fr/fr',
        paymentMethods: ['card', 'cash'],
      })
    })

    it('hides it once dismissed', async () => {
      renderFound()

      fireEvent.click(await screen.findByRole('button', { name: 'Dismiss' }))

      expect(screen.queryByRole('region', { name: 'Found on OpenStreetMap' })).not.toBeInTheDocument()
    })
  })

  it('ticks the means of payment, and checks the phone', () => {
    const draft = renderForm({ name: 'Louvre', category: 'visit', paymentMethods: ['cash'], phone: 'call us' })

    fireEvent.click(screen.getByRole('button', { name: 'Card' }))
    expect(draft.edit).toHaveBeenCalledWith({ paymentMethods: ['card', 'cash'] })
    fireEvent.click(screen.getByRole('button', { name: 'Cash' }))
    expect(draft.edit).toHaveBeenCalledWith({ paymentMethods: [] })

    fireEvent.click(screen.getByRole('button', { name: 'Add the place' }))
    expect(draft.save).not.toHaveBeenCalled()
    expect(screen.getByText('Digits, spaces and + ( ) . - only.')).toBeInTheDocument()
  })

  it('says a price is too high, with the highest one', () => {
    const draft = renderForm({ name: 'Louvre', category: 'visit', price: '2 000 000 000', currency: 'EUR' })

    fireEvent.click(screen.getByRole('button', { name: 'Add the place' }))

    expect(draft.save).not.toHaveBeenCalled()
    expect(screen.getByText('At most 1,000,000,000.')).toBeInTheDocument()
  })

  describe('the hours', () => {
    const range = (opens: string, closes: string) => ({ opens, closes })

    function renderEdit(place: Place, fields: Partial<DraftFields> = {}) {
      const draftControls = controls()
      renderWith(
        userWith('active'),
        <PlaceDraftPanel
          country="FR"
          draft={{
            step: 'form',
            position: { longitude: place.longitude, latitude: place.latitude },
            fields: { ...fieldsOf(place), ...fields },
            editing: place,
          }}
          controls={draftControls}
          places={[place]}
          address={NO_ADDRESS}
          onOpenPlace={vi.fn()}
        />,
      )
      return draftControls
    }

    it("sets a day from the place's week, adds a range and copies a day over the week", () => {
      const week = Array.from({ length: 7 }, () => [range('14:00', '18:00')])
      week[0] = []
      const draft = renderEdit({ ...LOUVRE, hours: { days: week }, hoursStatus: 'found' })

      expect(screen.getByText('From OpenStreetMap.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Change the hours' }))
      // Monday takes the hours of the nearest day open: Tuesday's.
      fireEvent.click(screen.getByRole('checkbox', { name: 'Open on Monday' }))
      expect(draft.edit).toHaveBeenLastCalledWith({ hours: [[range('14:00', '18:00')], ...week.slice(1)] })

      fireEvent.click(screen.getByRole('button', { name: 'Add a range on Tuesday' }))
      expect(draft.edit).toHaveBeenLastCalledWith({
        hours: [[], [range('14:00', '18:00'), range('14:00', '18:00')], ...week.slice(2)],
      })

      fireEvent.click(screen.getByRole('button', { name: 'Copy Tuesday over the whole week' }))
      expect(draft.edit).toHaveBeenLastCalledWith({ hours: Array.from({ length: 7 }, () => [range('14:00', '18:00')]) })
    })

    it('reads the times typed on 24 hours, once they make a time', () => {
      const week = Array.from({ length: 7 }, () => [range('14:00', '18:00')])
      const draft = renderEdit({ ...LOUVRE, hours: { days: week }, hoursStatus: 'found' })
      fireEvent.click(screen.getByRole('button', { name: 'Change the hours' }))
      const opens = screen.getByRole('textbox', { name: 'Opens on Monday' })

      fireEvent.change(opens, { target: { value: '930' } })
      expect(draft.edit).not.toHaveBeenCalled()
      fireEvent.blur(opens)

      expect(opens).toHaveValue('09:30')
      expect(draft.edit).toHaveBeenCalledWith({ hours: [[range('09:30', '18:00')], ...week.slice(1)] })
    })

    it('says why a day cannot be saved, and keeps the place unsaved', () => {
      const week = Array.from({ length: 7 }, (): { opens: string; closes: string }[] => [])
      week[2] = [range('18:00', '09:00'), range('19:00', '20:00')]
      const draft = renderEdit(LOUVRE, { hours: week })

      expect(screen.getByText(/A range must end after it starts/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(draft.save).not.toHaveBeenCalled()
    })

    it('asks before going back to OpenStreetMap from hours set by hand', () => {
      const week = Array.from({ length: 7 }, () => [range('10:00', '12:00')])
      const draft = renderEdit({ ...LOUVRE, hours: { days: week }, hoursStatus: 'manual' })

      expect(screen.getByText('Set by you.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Change the hours' }))
      fireEvent.click(screen.getByRole('button', { name: "Go back to OpenStreetMap's hours" }))
      expect(draft.edit).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

      expect(draft.edit).toHaveBeenCalledWith({ hours: 'osm' })
    })
  })

  it('clears a website in one tap', () => {
    const draft = renderForm({ name: 'Louvre', category: 'visit', website: 'https://www.louvre.fr/very/long/link' })

    fireEvent.click(screen.getByRole('button', { name: 'Clear the website' }))

    expect(draft.edit).toHaveBeenCalledWith({ website: '' })
  })

  it('clears a phone in one tap', () => {
    const draft = renderForm({ name: 'Louvre', category: 'visit', phone: '+33 1 40 20 53 17' })

    fireEvent.click(screen.getByRole('button', { name: 'Clear the phone' }))

    expect(draft.edit).toHaveBeenCalledWith({ phone: '' })
  })
})
