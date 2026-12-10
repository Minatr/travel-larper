import { useEffect, useState } from 'react'

import { type DraftFields, EMPTY_FIELDS, type PlaceDraft, type Position } from '../lib/placeDraft.ts'
import type { Place } from '../models/place.ts'
import { createPlace, type PlaceSaveError } from '../services/places.ts'

/** How long the message of a place just added stays, in milliseconds. */
const ADDED_MESSAGE_MS = 3000

/** The add flow of a place, from {@link usePlaceDraft}. */
export type PlaceDraftControls = {
  /** The place on its way, null when none. */
  draft: PlaceDraft | null
  /** True while the API saves it. */
  saving: boolean
  /** Why the last save failed, until the form changes. */
  error: PlaceSaveError | null
  /** Name of the place just added, for a short message; null otherwise. */
  added: string | null
  /** Offers to add a place at `position`, shown at `point` on the map. */
  ask: (position: Position, point: { x: number; y: number }) => void
  /** Drops the place on its way, at any step. */
  cancel: () => void
  /** From the offer to the position: the pin appears, to drag. */
  start: () => void
  /** Waits for a click on the map, where the pin will appear. */
  pick: () => void
  /** Puts the pin at `position`, to drag: from the offer, or from the wait for a click. */
  placeAt: (position: Position) => void
  /** Moves the pin. */
  move: (position: Position) => void
  /** From the position to the form, or back. */
  goTo: (step: 'position' | 'form') => void
  /** Changes what is typed in the form. */
  edit: (fields: Partial<DraftFields>) => void
  /** Saves the place, once its form is complete. */
  save: () => void
}

/**
 * Adds a place to the user's library on the map of `country` (upper case): offered at a point, placed, named, then
 * saved; `onAdded` receives it once saved. Opening another country drops the place on its way.
 */
export function usePlaceDraft(country: string, onAdded: (place: Place) => void): PlaceDraftControls {
  const [current, setCurrent] = useState<{ country: string; draft: PlaceDraft } | null>(null)
  const draft = current?.country === country ? current.draft : null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<PlaceSaveError | null>(null)
  const [added, setAdded] = useState<string | null>(null)

  useEffect(() => {
    if (added === null) {
      return
    }
    const timer = window.setTimeout(() => setAdded(null), ADDED_MESSAGE_MS)
    return () => window.clearTimeout(timer)
  }, [added])

  const update = (next: PlaceDraft | null) => {
    setCurrent(next === null ? null : { country, draft: next })
    setError(null)
  }

  return {
    draft,
    saving,
    error,
    added,
    ask: (position, point) => update({ step: 'asking', position, point }),
    cancel: () => update(null),
    start: () => {
      if (draft?.step === 'asking') {
        update({ step: 'position', position: draft.position, fields: EMPTY_FIELDS })
      }
    },
    pick: () => update({ step: 'picking' }),
    placeAt: (position) => update({ step: 'position', position, fields: EMPTY_FIELDS }),
    move: (position) => {
      if (draft?.step === 'position' || draft?.step === 'form') {
        update({ ...draft, position })
      }
    },
    goTo: (step) => {
      if (draft?.step === 'position' || draft?.step === 'form') {
        update({ step, position: draft.position, fields: draft.fields })
      }
    },
    edit: (fields) => {
      if (draft?.step === 'form') {
        update({ ...draft, fields: { ...draft.fields, ...fields } })
      }
    },
    save: () => {
      if (draft?.step !== 'form' || saving) {
        return
      }
      const { position, fields } = draft
      const name = fields.name.trim()
      if (name === '' || fields.category === null) {
        return
      }
      setSaving(true)
      void createPlace({
        country,
        name,
        category: fields.category,
        mustDo: fields.mustDo,
        latitude: position.latitude,
        longitude: position.longitude,
      }).then((result) => {
        setSaving(false)
        if (result.ok) {
          onAdded(result.place)
          setCurrent(null)
          setAdded(result.place.name)
        } else {
          setError(result.error)
        }
      })
    },
  }
}
