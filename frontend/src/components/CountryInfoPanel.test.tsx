import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthState } from '../hooks/authContext.ts'
import type { PlaceFilterControls } from '../hooks/usePlaceFilters.ts'
import type { PlaceSheetControls } from '../hooks/usePlaceSheet.ts'
import type { PlaceSortControls } from '../hooks/usePlaceSort.ts'
import type { PlacesState } from '../hooks/usePlaces.ts'
import type { Bounds } from '../lib/geo.ts'
import type { Position } from '../lib/placeDraft.ts'
import { NO_FILTERS, type PlaceFilters } from '../lib/placeFilters.ts'
import type { PlaceSort } from '../lib/placeSort.ts'
import type { AccountStatus } from '../models/auth.ts'
import type { Place } from '../models/place.ts'
import { CountryInfoPanel } from './CountryInfoPanel.tsx'

const VISITOR: AuthState = { status: 'anonymous' }

function userWith(status: AccountStatus): AuthState {
  return {
    status: 'authenticated',
    user: {
      id: '6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60',
      displayName: 'Bob',
      email: 'bob@example.com',
      status,
      role: 'user',
    },
  }
}

function filterControls(filters: PlaceFilters, area: Bounds | null = null): PlaceFilterControls {
  return {
    filters,
    area,
    toggleCategory: vi.fn(),
    toggleMustDo: vi.fn(),
    toggleHideVisited: vi.fn(),
    toggleVisibleOnly: vi.fn(),
    setArea: vi.fn(),
    clear: vi.fn(),
  }
}

function sortControls(sort: PlaceSort, origin: Position | null = null, placeId: string | null = null) {
  return {
    sort,
    origin,
    placeId,
    status: 'idle',
    choose: vi.fn(),
    placePoint: vi.fn(),
    movePoint: vi.fn(),
    doneAdjusting: vi.fn(),
    pickPoint: vi.fn(),
    cancelPicking: vi.fn(),
    around: vi.fn(),
    clear: vi.fn(),
  } satisfies PlaceSortControls
}

function renderPanel(
  territories: { count: number; list: ReactNode } | null = null,
  auth: AuthState = VISITOR,
  places: PlacesState = { kind: 'locked' },
  sheet: PlaceSheetControls = sheetWith(null),
  filters: PlaceFilterControls = filterControls(NO_FILTERS),
  sort: PlaceSortControls = sortControls('default'),
) {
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
      <MemoryRouter initialEntries={['/countries/FR']}>
        <CountryInfoPanel
          code="FR"
          title="France"
          places={places}
          territories={territories}
          sheet={sheet}
          filters={filters}
          sort={sort}
          onEditPlace={vi.fn()}
        />
      </MemoryRouter>
    </AuthContext>,
  )
}

function sheetWith(selected: Place | null): PlaceSheetControls {
  return {
    selected,
    select: vi.fn(),
    close: vi.fn(),
    toggle: vi.fn(),
    remove: vi.fn(),
    removing: false,
    error: null,
    lookup: null,
    lookUpHours: vi.fn(),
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

const COUNTRY_INFO = {
  code: 'FR',
  currencies: ['EUR'],
  languages: [{ code: 'fr', name: 'French' }],
  summary: { status: 'available', text: 'A country.', url: 'https://w/France' },
}

// The fact sheet, and the note routes answered by `saveNote` (PUT) with "Navigo" stored at first.
function stubNotes(saveNote: (body: string) => Response = (body) => Response.json(JSON.parse(body))) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url === '/api/countries/FR/notes') {
      return Promise.resolve(
        init?.method === 'PUT'
          ? saveNote(init.body as string)
          : Response.json({ note: 'Navigo', updatedAt: '2026-11-30T12:00:00Z' }),
      )
    }
    return Promise.resolve(Response.json(COUNTRY_INFO))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function stubInfo(summary: object) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        Response.json({ code: 'FR', currencies: ['EUR'], languages: [{ code: 'fr', name: 'French' }], summary }),
      ),
    ),
  )
}

describe('CountryInfoPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('asks the backend in the app language, and shows the way back, the flag and the name', async () => {
    stubInfo({ status: 'available', text: 'A country.', url: 'https://w/France' })

    renderPanel()

    expect(fetch).toHaveBeenCalledWith('/api/countries/FR?lang=en', expect.anything())
    expect(screen.getByRole('link', { name: 'Back to the globe' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('heading', { name: 'France' })).toBeInTheDocument()
    expect(await screen.findByText('A country.')).toBeInTheDocument()
  })

  it('says when the summary is missing in this language, without another language', async () => {
    stubInfo({ status: 'missing' })

    renderPanel()

    expect(await screen.findByText('No summary in English for this country yet.')).toBeInTheDocument()
    expect(screen.getAllByText('Euro · €').length).toBeGreaterThan(0)
  })

  it('keeps the facts when only the summary is unavailable', async () => {
    stubInfo({ status: 'unavailable' })

    renderPanel()

    expect(await screen.findByText('The summary is unavailable for now. Try again later.')).toBeInTheDocument()
    expect(screen.getAllByText('French').length).toBeGreaterThan(0)
  })

  it('says when the backend cannot answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    renderPanel()

    expect(
      await screen.findByText('This country’s information is unavailable for now. Try again later.'),
    ).toBeInTheDocument()
  })

  it('unfolds and folds on a phone with its handle', async () => {
    stubInfo({ status: 'missing' })
    renderPanel()
    await screen.findByText('No summary in English for this country yet.')

    const handle = screen.getByRole('button', { name: 'Show the whole country sheet' })
    expect(handle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(handle)

    expect(screen.getByRole('button', { name: 'Fold the country sheet' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('has no territories tab without distant territories', async () => {
    stubInfo({ status: 'missing' })
    renderPanel()
    await screen.findByText('No summary in English for this country yet.')

    fireEvent.click(screen.getByRole('button', { name: 'Show the whole country sheet' }))

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Overview', 'Places'])
  })

  it('shows the distant territories in their own tab once unfolded', async () => {
    stubInfo({ status: 'missing' })
    renderPanel({ count: 5, list: <p>Passes</p> })
    await screen.findByText('No summary in English for this country yet.')

    fireEvent.click(screen.getByRole('button', { name: 'Show the whole country sheet' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Distant territories 5' }))

    expect(screen.getByRole('tab', { name: 'Distant territories 5' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Passes')).toBeInTheDocument()
  })

  it('unfolds and folds when a finger drags its top', async () => {
    stubInfo({ status: 'missing' })
    renderPanel()
    await screen.findByText('No summary in English for this country yet.')
    const handle = screen.getByRole('button', { name: 'Show the whole country sheet' })

    fireEvent.pointerDown(handle, { pointerType: 'touch', clientY: 500 })
    fireEvent.pointerUp(handle, { pointerType: 'touch', clientY: 400 })
    fireEvent.click(handle)

    expect(handle).toHaveAttribute('aria-expanded', 'true')

    fireEvent.pointerDown(handle, { pointerType: 'touch', clientY: 400 })
    fireEvent.pointerUp(handle, { pointerType: 'touch', clientY: 500 })
    fireEvent.click(handle)

    expect(handle).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows the notes and the places at once, while the fact sheet still loads', async () => {
    // The fact sheet never answers (Wikivoyage slow): the notes answer.
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url === '/api/countries/FR/notes'
          ? Promise.resolve(Response.json({ note: 'Navigo', updatedAt: '2026-11-30T12:00:00Z' }))
          : new Promise<Response>(() => {}),
      ),
    )
    renderPanel(null, userWith('active'), { kind: 'ready', places: [place('Louvre')] })

    expect(await screen.findByRole('textbox', { name: 'My notes' })).toHaveValue('Navigo')
    expect(screen.getAllByText('Louvre').length).toBeGreaterThan(0)
    expect(screen.getByRole('status', { name: 'Loading the country sheet…' })).toBeInTheDocument()
  })

  it('still invites a visitor to log in when the backend cannot answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    renderPanel()

    const notes = await screen.findByRole('region', { name: 'My notes' })
    expect(within(notes).getByRole('link', { name: 'Log in' })).toBeInTheDocument()
  })

  it('invites a visitor to log in for notes, after the summary, coming back here', async () => {
    stubInfo({ status: 'available', text: 'A country.', url: 'https://w/France' })
    renderPanel()

    const notes = await screen.findByRole('region', { name: 'My notes' })

    expect(within(notes).getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/login?redirect=%2Fcountries%2FFR',
    )
    expect(within(notes).getByRole('link', { name: 'Create one' })).toHaveAttribute(
      'href',
      '/register?redirect=%2Fcountries%2FFR',
    )
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalledWith('/api/countries/FR/notes', expect.anything())
  })

  it('tells a pending account why it cannot keep notes', async () => {
    stubInfo({ status: 'missing' })
    renderPanel(null, userWith('pending'))

    const notes = await screen.findByRole('region', { name: 'My notes' })

    expect(notes).toHaveTextContent('An admin has to approve your account before you can keep notes.')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('shows the note of an active account before the summary, and saves what is typed', async () => {
    const fetchMock = stubNotes()
    renderPanel(null, userWith('active'))

    const field = await screen.findByRole('textbox', { name: 'My notes' })
    expect(field).toHaveValue('Navigo')
    const summary = await screen.findByText('A country.')
    expect(field.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.change(field, { target: { value: 'Navigo : 30 €' } })

    expect(await screen.findByText('Saved · private', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/countries/FR/notes',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ note: 'Navigo : 30 €' }) }),
    )
  })

  it('keeps the text and says so when a save fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubNotes(() => Response.json({ code: 'internal_error', message: '' }, { status: 500 }))
    const { unmount } = renderPanel(null, userWith('active'))

    const field = await screen.findByRole('textbox', { name: 'My notes' })
    fireEvent.change(field, { target: { value: 'TGV' } })

    expect(await screen.findByText('Not saved yet, trying again…', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(field).toHaveValue('TGV')

    // Leaving with the text still not saved tries once more; waited for here, while fetch is still stubbed.
    unmount()
    await waitFor(() =>
      expect(console.error).toHaveBeenCalledWith('country note failed to save on leaving', expect.anything()),
    )
  })

  it('invites a visitor to log in in the places tab', async () => {
    stubInfo({ status: 'missing' })
    renderPanel()
    await screen.findByText('No summary in English for this country yet.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places' }))

    expect(screen.getByText('Log in to save your places')).toBeInTheDocument()
    expect(screen.queryByText('No summary in English for this country yet.')).not.toBeInTheDocument()
  })

  it('tells a pending account why it cannot keep places', async () => {
    stubNotes()
    renderPanel(null, userWith('pending'))
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places' }))

    expect(screen.getByText('An admin must approve your account before you can keep places.')).toBeInTheDocument()
  })

  it('says when there is no place in the country yet, without a summary in the overview', async () => {
    stubNotes()
    renderPanel(null, userWith('active'), { kind: 'ready', places: [] })
    await screen.findByText('A country.')
    expect(screen.queryByText(/My places/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Places 0' }))

    expect(screen.getByText('Nothing here yet')).toBeInTheDocument()
  })

  it('sums up the places in the overview, must-do first, and lists them in their tab', async () => {
    stubNotes()
    const places = [
      place('Canal Saint-Martin', { category: 'nature', visited: true }),
      place('Le Comptoir', { category: 'food' }),
      place('Louvre', { mustDo: true }),
      place('Rex Club', { category: 'nightlife' }),
    ]
    renderPanel(null, userWith('active'), { kind: 'ready', places })

    expect(await screen.findByText('My places · 4')).toBeInTheDocument()
    expect(screen.getByText('Louvre, Canal Saint-Martin, Le Comptoir')).toBeInTheDocument()
    expect(screen.getByText('and 1 other')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'See all' }))

    expect(screen.getByRole('tab', { name: 'Places 4' })).toHaveAttribute('aria-selected', 'true')
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => row.querySelector('.truncate')?.textContent)).toEqual([
      'Louvre',
      'Canal Saint-Martin',
      'Le Comptoir',
      'Rex Club',
    ])
    expect(within(rows[0]).getByRole('img', { name: 'Must-do' })).toBeInTheDocument()
    expect(within(rows[1]).getByText('Nature · visited')).toBeInTheDocument()
  })

  it('opens the sheet of a place chosen in the list', async () => {
    stubNotes()
    const places = [place('Louvre'), place('Le Comptoir', { category: 'food' })]
    const sheet = sheetWith(null)
    renderPanel(null, userWith('active'), { kind: 'ready', places }, sheet)
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 2' }))
    fireEvent.click(screen.getByRole('button', { name: /Le Comptoir/ }))

    expect(sheet.select).toHaveBeenCalledWith('id-Le Comptoir')
  })

  it('shows the sheet of the selected place in the places tab', async () => {
    stubNotes()
    const louvre = place('Louvre', { mustDo: true })
    renderPanel(null, userWith('active'), { kind: 'ready', places: [louvre] }, sheetWith(louvre))

    expect(await screen.findByRole('heading', { name: 'Louvre' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Places 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Must-do' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('filters the list, counts what is left in the tab and hands the chips to the filters', async () => {
    stubNotes()
    const places = [
      place('Canal Saint-Martin', { category: 'nature', visited: true }),
      place('Le Comptoir', { category: 'food' }),
      place('Louvre', { mustDo: true }),
      place('Orsay'),
    ]
    const filters = filterControls({ ...NO_FILTERS, categories: ['visit'] })
    renderPanel(null, userWith('active'), { kind: 'ready', places }, sheetWith(null), filters)
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 2 of 4' }))
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => row.querySelector('.truncate')?.textContent)).toEqual(['Louvre', 'Orsay'])
    expect(screen.getByText('2 places of 4')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Filter, 1 filter on' }))
    const bar = await screen.findByRole('group', { name: 'Filter the places' })
    expect(within(bar).getByRole('button', { name: 'Sight' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(within(bar).getByRole('button', { name: 'Restaurant' }))
    fireEvent.click(within(bar).getByRole('button', { name: 'To do absolutely' }))
    fireEvent.click(within(bar).getByRole('button', { name: 'Hide visited' }))

    expect(filters.toggleCategory).toHaveBeenCalledWith('food')
    expect(filters.toggleMustDo).toHaveBeenCalled()
    expect(filters.toggleHideVisited).toHaveBeenCalled()
  })

  it('offers to hide the visited places only when some are', async () => {
    stubNotes()
    renderPanel(null, userWith('active'), { kind: 'ready', places: [place('Louvre')] })
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 1' }))
    expect(screen.getByText('1 place')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))

    expect(await screen.findByRole('button', { name: 'To do absolutely' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hide visited' })).not.toBeInTheDocument()
  })

  it('says when no place passes the filters, and clears them', async () => {
    stubNotes()
    const filters = filterControls({ ...NO_FILTERS, mustDo: true })
    renderPanel(null, userWith('active'), { kind: 'ready', places: [place('Louvre')] }, sheetWith(null), filters)
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 0 of 1' }))
    expect(screen.getByText('No place matches these filters.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear the filters' }))

    expect(filters.clear).toHaveBeenCalled()
  })

  it('sorts the list by the order chosen, and offers the others', async () => {
    stubNotes()
    const places = [place('Orsay'), place('Arc de Triomphe'), place('Louvre', { mustDo: true })]
    const sort = sortControls('name')
    renderPanel(null, userWith('active'), { kind: 'ready', places }, sheetWith(null), filterControls(NO_FILTERS), sort)
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 3' }))
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => row.querySelector('.truncate')?.textContent)).toEqual([
      'Arc de Triomphe',
      'Louvre',
      'Orsay',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Sort, now By name' }))
    expect(await screen.findByRole('radio', { name: 'By name' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Nearest to me' }))

    expect(sort.choose).toHaveBeenCalledWith('nearMe')
  })

  it('shows the distance to the point chosen, nearest first, and the way to change it', async () => {
    stubNotes()
    const places = [place('Far', { latitude: 48.9 }), place('Near', { latitude: 48.8605 })]
    const sort = sortControls('nearPoint', { latitude: 48.86, longitude: 2.34 })
    renderPanel(null, userWith('active'), { kind: 'ready', places }, sheetWith(null), filterControls(NO_FILTERS), sort)
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 2' }))
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => row.querySelector('.truncate')?.textContent)).toEqual(['Near', 'Far'])
    expect(within(rows[0]).getByText('60 m')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Change the point' }))

    expect(sort.pickPoint).toHaveBeenCalled()
  })

  it('says when the position is unavailable, and offers to pick a point', async () => {
    stubNotes()
    const sort = { ...sortControls('nearMe'), status: 'unavailable' as const }
    renderPanel(
      null,
      userWith('active'),
      { kind: 'ready', places: [place('Louvre')] },
      sheetWith(null),
      filterControls(NO_FILTERS),
      sort,
    )
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 1' }))
    expect(screen.getByText(/Your position is unavailable/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pick a point on the map' }))

    expect(sort.pickPoint).toHaveBeenCalled()
  })

  it('opens the filters as a sheet on a phone, its button saying how many places are left', async () => {
    vi.stubGlobal('innerWidth', 375)
    stubNotes()
    const places = [place('Louvre'), place('Le Comptoir', { category: 'food' })]
    const filters = filterControls({ ...NO_FILTERS, categories: ['food'] })
    renderPanel(null, userWith('active'), { kind: 'ready', places }, sheetWith(null), filters)
    await screen.findByText('A country.')
    fireEvent.click(screen.getByRole('button', { name: 'Show the whole country sheet' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Places 1 of 2' }))

    fireEvent.click(screen.getByRole('button', { name: 'Filter, 1 filter on' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filters' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show the place' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('sorts around a place chosen in the menu', async () => {
    stubNotes()
    const places = [place('Orsay'), place('Louvre')]
    const sort = sortControls('default')
    renderPanel(null, userWith('active'), { kind: 'ready', places }, sheetWith(null), filterControls(NO_FILTERS), sort)
    await screen.findByText('A country.')
    fireEvent.click(screen.getByRole('tab', { name: 'Places 2' }))

    fireEvent.click(screen.getByRole('button', { name: 'Sort, now Default' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Nearest to a place' }))
    const choices = screen.getByRole('radiogroup', { name: 'Around which place?' })
    expect(
      within(choices)
        .getAllByRole('radio')
        .map((choice) => choice.textContent),
    ).toEqual(['Louvre', 'Orsay'])
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search among your places' }), {
      target: { value: 'louv' },
    })
    expect(
      within(choices)
        .getAllByRole('radio')
        .map((choice) => choice.textContent),
    ).toEqual(['Louvre'])
    fireEvent.click(within(choices).getByRole('radio', { name: 'Louvre' }))

    expect(sort.around).toHaveBeenCalledWith('id-Louvre')
  })

  it('lists the place sorted around first, as the start, and offers to clear it', async () => {
    stubNotes()
    const places = [place('Far', { latitude: 48.9 }), place('Louvre'), place('Near', { latitude: 48.8605 })]
    const sort = sortControls('nearPlace', null, 'id-Louvre')
    renderPanel(null, userWith('active'), { kind: 'ready', places }, sheetWith(null), filterControls(NO_FILTERS), sort)
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 3' }))
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => row.querySelector('.truncate')?.textContent)).toEqual(['Louvre', 'Near', 'Far'])
    expect(within(rows[0]).getByText('start')).toBeInTheDocument()
    expect(within(rows[1]).getByText('60 m')).toBeInTheDocument()
    expect(screen.getByText(/Around Louvre/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))

    expect(sort.clear).toHaveBeenCalled()
  })

  it('keeps only the places in the area in sight once asked, on a computer', async () => {
    stubNotes()
    const places = [place('Louvre'), place('Bouchon', { latitude: 45.76, longitude: 4.83 })]
    const filters = filterControls({ ...NO_FILTERS, visibleOnly: true }, [2.2, 48.8, 2.5, 48.9])
    renderPanel(null, userWith('active'), { kind: 'ready', places }, sheetWith(null), filters)
    await screen.findByText('A country.')

    fireEvent.click(screen.getByRole('tab', { name: 'Places 1 of 2' }))
    expect(screen.getAllByRole('listitem').map((row) => row.querySelector('.truncate')?.textContent)).toEqual([
      'Louvre',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Filter, 1 filter on' }))
    const area = await screen.findByRole('switch', { name: 'Only the area in sight' })
    expect(area).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(area)

    expect(filters.toggleVisibleOnly).toHaveBeenCalled()
  })
})
