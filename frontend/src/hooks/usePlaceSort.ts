import { useState } from 'react'

import type { Position } from '../lib/placeDraft.ts'
import type { PlaceSort } from '../lib/placeSort.ts'

/** localStorage key holding the order last chosen, by name or as added: the nearest is chosen again each time. */
const STORAGE_KEY = 'placeSort'

// The user's position: a minute old at most, given up after 10 s.
const POSITION_MAX_AGE_MS = 60_000
const POSITION_TIMEOUT_MS = 10_000

/**
 * Where the nearest places are counted from: the user's position, being looked up or unavailable (refused, or no
 * position on this device), or a point being picked on the map, then adjusted there before going back to the list.
 */
export type OriginStatus = 'idle' | 'locating' | 'unavailable' | 'picking' | 'adjusting'

/** The order of a country's places, from {@link usePlaceSort}. */
export type PlaceSortControls = {
  sort: PlaceSort
  /** Where the distances are counted from, once known; a place's own position, sorted around it. */
  origin: Position | null
  /** The place the list is sorted around, chosen from its sheet. */
  placeId: string | null
  status: OriginStatus
  /** Orders by `sort`: the nearest to the user asks for their position, the nearest to a point waits for one. */
  choose: (sort: PlaceSort) => void
  /** Puts the point the nearest places are counted from, picked on the map; `adjust` waits for it to be adjusted. */
  placePoint: (position: Position, adjust: boolean) => void
  /** Moves the point, dragged on the map. */
  movePoint: (position: Position) => void
  /** Done adjusting the point: back to the list. */
  doneAdjusting: () => void
  /** Picks the point again on the map. */
  pickPoint: () => void
  /** Gives up picking a point. */
  cancelPicking: () => void
  /** Sorts around the place `placeId`. */
  around: (placeId: string) => void
  /** Back to the order remembered, by name or the default one. */
  clear: () => void
}

type SortState = {
  country: string
  sort: PlaceSort
  origin: Position | null
  placeId: string | null
  status: OriginStatus
}

/**
 * The order of the places of `country`: by name or as added is remembered on this browser; the nearest ones are
 * counted from a position or a point good for this country only, so another country starts again from that order.
 */
export function usePlaceSort(country: string): PlaceSortControls {
  const [state, setState] = useState<SortState>(() => fresh(country))
  const current = state.country === country ? state : fresh(country)
  const set = (changes: Partial<SortState>) => setState({ ...current, ...changes })

  function locate() {
    set({ status: 'locating' })
    // Answered later: ignored if the user went on to another country or order meanwhile.
    const stillWanted = (previous: SortState) => previous.country === country && previous.status === 'locating'
    const unavailable = () =>
      setState((previous) =>
        stillWanted(previous) ? { ...previous, sort: 'nearMe', placeId: null, status: 'unavailable' } : previous,
      )
    if (!('geolocation' in navigator)) {
      unavailable()
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        setState((previous) =>
          stillWanted(previous)
            ? {
                ...previous,
                sort: 'nearMe',
                placeId: null,
                origin: { latitude: coords.latitude, longitude: coords.longitude },
                status: 'idle',
              }
            : previous,
        ),
      unavailable,
      { maximumAge: POSITION_MAX_AGE_MS, timeout: POSITION_TIMEOUT_MS },
    )
  }

  return {
    sort: current.sort,
    origin: current.origin,
    placeId: current.placeId,
    status: current.status,
    choose: (sort) => {
      if (sort === 'nearMe') {
        locate()
      } else if (sort === 'nearPoint') {
        set({ status: 'picking' })
      } else {
        storeSort(sort)
        set({ sort, origin: null, placeId: null, status: 'idle' })
      }
    },
    placePoint: (position, adjust) =>
      set({ sort: 'nearPoint', origin: position, placeId: null, status: adjust ? 'adjusting' : 'idle' }),
    movePoint: (position) => set({ origin: position }),
    doneAdjusting: () => set({ status: 'idle' }),
    pickPoint: () => set({ status: 'picking' }),
    cancelPicking: () => set({ status: current.sort === 'nearMe' && current.origin === null ? 'unavailable' : 'idle' }),
    around: (placeId) => set({ sort: 'nearPlace', origin: null, placeId, status: 'idle' }),
    clear: () => setState(fresh(country)),
  }
}

function fresh(country: string): SortState {
  return { country, sort: storedSort(), origin: null, placeId: null, status: 'idle' }
}

// localStorage can be missing or refuse access (private browsing, blocked storage): then the default applies.
function storedSort(): PlaceSort {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'name' ? 'name' : 'default'
  } catch {
    return 'default'
  }
}

function storeSort(sort: PlaceSort) {
  try {
    window.localStorage.setItem(STORAGE_KEY, sort)
  } catch {
    // Not remembered: the default order applies on the next visit.
  }
}
