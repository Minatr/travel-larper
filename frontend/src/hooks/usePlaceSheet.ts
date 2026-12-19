import { useState } from 'react'

import type { Place } from '../models/place.ts'
import { deletePlace, type PlaceChangeError, updatePlace } from '../services/places.ts'
import { type HoursLookupState, useHoursLookup } from './useHoursLookup.ts'
import type { PlacesControls } from './usePlaces.ts'

/** What went wrong in the sheet of a place, until the next try. */
export type PlaceSheetError = 'save' | 'delete'

/** The sheet of the selected place, from {@link usePlaceSheet}. */
export type PlaceSheetControls = {
  /** The place whose sheet is open, null when none. */
  selected: Place | null
  /** Opens the sheet of a place. */
  select: (id: string) => void
  /** Closes the sheet. */
  close: () => void
  /** Ticks or unticks "must-do" or "visited", saved at once. */
  toggle: (field: 'mustDo' | 'visited') => void
  /** Deletes the place, from the library and every trip. */
  remove: () => void
  /** True while it is being deleted. */
  removing: boolean
  /** What went wrong last, null otherwise. */
  error: PlaceSheetError | null
  /** Where the lookup of the selected place's hours stands. */
  lookup: HoursLookupState | null
  /** Looks up a place's hours in OpenStreetMap: once added, or asked on its sheet. */
  lookUpHours: (place: Place) => void
}

/**
 * The sheet of a place on the map of `country` (upper case): which place is selected, and its changes saved at once.
 * The map and the list show a change before the API answers, and go back if it fails. A place deleted elsewhere
 * leaves the map with `onGone`; one deleted here, with `onRemoved`. Opening another country closes the sheet.
 */
export function usePlaceSheet(
  country: string,
  places: PlacesControls,
  onRemoved: (place: Place) => void,
  onGone: () => void,
): PlaceSheetControls {
  const [selection, setSelection] = useState<{ country: string; id: string } | null>(null)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<PlaceSheetError | null>(null)
  const lookups = useHoursLookup(places)
  const selectedId = selection?.country === country ? selection.id : null
  const selected =
    places.state.kind === 'ready' ? (places.state.places.find(({ id }) => id === selectedId) ?? null) : null

  const select = (id: string | null) => {
    setSelection(id === null ? null : { country, id })
    setError(null)
  }
  const leave = (place: Place, why: PlaceChangeError, onFailed: () => void) => {
    if (why === 'gone') {
      places.removePlace(place.id)
      select(null)
      onGone()
    } else {
      onFailed()
    }
  }

  return {
    selected,
    select,
    close: () => select(null),
    toggle: (field) => {
      if (selected === null) {
        return
      }
      const before = selected
      places.replacePlace({ ...before, [field]: !before[field] })
      setError(null)
      void updatePlace(before.id, { [field]: !before[field] }).then((result) => {
        if (result.ok) {
          places.replacePlace(result.place)
        } else {
          leave(before, result.error, () => {
            places.replacePlace(before)
            setError('save')
          })
        }
      })
    },
    remove: () => {
      if (selected === null || removing) {
        return
      }
      const place = selected
      setRemoving(true)
      setError(null)
      void deletePlace(place.id).then((result) => {
        setRemoving(false)
        // Gone already: the wish is granted all the same.
        if (result.ok || result.error === 'gone') {
          places.removePlace(place.id)
          select(null)
          onRemoved(place)
        } else {
          setError('delete')
        }
      })
    },
    removing,
    error,
    lookup: selected === null ? null : lookups.of(selected.id),
    lookUpHours: lookups.lookUp,
  }
}
