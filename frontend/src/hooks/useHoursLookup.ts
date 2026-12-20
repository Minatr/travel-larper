import { useState } from 'react'

import type { Place } from '../models/place.ts'
import { lookupPlaceHours } from '../services/places.ts'
import type { PlacesControls } from './usePlaces.ts'

/**
 * Where the lookup of a place's hours stands, in this visit: `looking`, `failed` (worth trying again), `dailyLimit`
 * (tomorrow), `none` (OpenStreetMap knows none). Null when there is nothing to tell: never asked, or hours found.
 */
export type HoursLookupState = 'looking' | 'failed' | 'dailyLimit' | 'none'

/** The lookups of places' hours, from {@link useHoursLookup}. */
export type HoursLookupControls = {
  /** Where the lookup of the place `id` stands. */
  of: (id: string) => HoursLookupState | null
  /** Looks up the hours of a place, unless already under way; the list shows them once saved. */
  lookUp: (place: Place) => void
}

/**
 * Looks up places' hours in OpenStreetMap (Nominatim, through the API) and keeps where each lookup stands, in memory:
 * a place never looked up says so on its sheet, whatever happened here before.
 */
export function useHoursLookup(places: PlacesControls): HoursLookupControls {
  const [lookups, setLookups] = useState<Record<string, HoursLookupState | null>>({})
  const update = (id: string, state: HoursLookupState | null) =>
    setLookups((previous) => ({ ...previous, [id]: state }))

  return {
    of: (id) => lookups[id] ?? null,
    lookUp: (place) => {
      if (lookups[place.id] === 'looking') {
        return
      }
      update(place.id, 'looking')
      void lookupPlaceHours(place.id).then((result) => {
        if (result.ok) {
          places.replacePlace(result.place)
          update(place.id, result.place.hoursStatus === 'missing' ? 'none' : null)
        } else if (result.error === 'gone') {
          places.removePlace(place.id)
          update(place.id, null)
        } else if (result.error === 'manual') {
          // Set by hand meanwhile: the hand wins, and the place shows them once reloaded.
          update(place.id, null)
        } else {
          update(place.id, result.error)
        }
      })
    },
  }
}
