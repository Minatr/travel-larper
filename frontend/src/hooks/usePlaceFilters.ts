import { useState } from 'react'

import type { Bounds } from '../lib/geo.ts'
import { NO_FILTERS, type PlaceFilters, toggleCategory } from '../lib/placeFilters.ts'
import type { PlaceCategory } from '../models/place.ts'

/** The filters of a country's places, from {@link usePlaceFilters}. */
export type PlaceFilterControls = {
  filters: PlaceFilters
  /** The part of the map in sight, for "only the area in sight"; null until the map reports it. */
  area: Bounds | null
  toggleCategory: (category: PlaceCategory) => void
  toggleMustDo: () => void
  toggleHideVisited: () => void
  toggleVisibleOnly: () => void
  /** Called by the map with the part in sight, after each move while "only the area in sight" is on. */
  setArea: (area: Bounds) => void
  /** Turns every filter off. */
  clear: () => void
}

type FiltersState = { country: string; filters: PlaceFilters; area: Bounds | null }

/**
 * The filters of the places of `country`, kept for the visit only: another country starts without any, its
 * categories not being the same.
 */
export function usePlaceFilters(country: string): PlaceFilterControls {
  const [state, setState] = useState<FiltersState>({ country, filters: NO_FILTERS, area: null })
  const current = state.country === country ? state : { country, filters: NO_FILTERS, area: null }
  const { filters } = current
  const set = (next: PlaceFilters) => setState({ ...current, filters: next })
  return {
    filters,
    area: current.area,
    toggleCategory: (category) => set(toggleCategory(filters, category)),
    toggleMustDo: () => set({ ...filters, mustDo: !filters.mustDo }),
    toggleHideVisited: () => set({ ...filters, hideVisited: !filters.hideVisited }),
    toggleVisibleOnly: () => set({ ...filters, visibleOnly: !filters.visibleOnly }),
    setArea: (area) =>
      setState((previous) =>
        previous.country === country ? { ...previous, area } : { country, filters: NO_FILTERS, area },
      ),
    clear: () => set(NO_FILTERS),
  }
}
