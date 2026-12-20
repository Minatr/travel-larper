import { useState } from 'react'

import { NO_FILTERS, type PlaceFilters, toggleCategory } from '../lib/placeFilters.ts'
import type { PlaceCategory } from '../models/place.ts'

/** The filters of a country's places, from {@link usePlaceFilters}. */
export type PlaceFilterControls = {
  filters: PlaceFilters
  toggleCategory: (category: PlaceCategory) => void
  toggleMustDo: () => void
  toggleHideVisited: () => void
  /** Turns every filter off. */
  clear: () => void
}

/**
 * The filters of the places of `country`, kept for the visit only: another country starts without any, its
 * categories not being the same.
 */
export function usePlaceFilters(country: string): PlaceFilterControls {
  const [state, setState] = useState({ country, filters: NO_FILTERS })
  const filters = state.country === country ? state.filters : NO_FILTERS
  const set = (next: PlaceFilters) => setState({ country, filters: next })
  return {
    filters,
    toggleCategory: (category) => set(toggleCategory(filters, category)),
    toggleMustDo: () => set({ ...filters, mustDo: !filters.mustDo }),
    toggleHideVisited: () => set({ ...filters, hideVisited: !filters.hideVisited }),
    clear: () => set(NO_FILTERS),
  }
}
