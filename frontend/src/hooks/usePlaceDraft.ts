import { useState } from 'react'

import {
  detailsOf,
  type DraftFields,
  EMPTY_FIELDS,
  fieldsOf,
  hasInput,
  hoursChange,
  placeChanges,
  type PlaceDraft,
  placedDraft,
  type Position,
} from '../lib/placeDraft.ts'
import type { Place, PlaceCategory, PlaceUpdate } from '../models/place.ts'
import type { KnownAddress } from '../services/placeFinder.ts'
import { createPlace, deletePlaceHours, type PlaceSaveError, setPlaceHours, updatePlace } from '../services/places.ts'
import type { HoursChoice } from '../lib/hoursGrid.ts'

/** The add flow of a place, from {@link usePlaceDraft}. */
export type PlaceDraftControls = {
  /** The place on its way, null when none. */
  draft: PlaceDraft | null
  /** True while the API saves it. */
  saving: boolean
  /** Why the last save failed, until the form changes. */
  error: PlaceSaveError | null
  /** Offers to add a place at `position`, shown at `point` on the map. */
  ask: (position: Position, point: { x: number; y: number }) => void
  /**
   * Drops the place on its way, at any step; once something is typed, asks first, on its form (`discarding`). Asked,
   * keeps it instead, as Escape closes a question.
   */
  cancel: () => void
  /** True while asking whether to drop what is typed. */
  discarding: boolean
  /** Drops the place on its way, without asking. */
  discard: () => void
  /** Keeps the place on its way, once asked. */
  keepEditing: () => void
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
  /** Opens the form of an existing place, to change it. */
  startEdit: (place: Place) => void
  /**
   * Puts the pin of a place found by the search at `position`, named, its category guessed when known; its
   * OpenStreetMap object (`osmRef`) is saved with it, to read its hours.
   */
  startFound: (position: Position, name: string, category: PlaceCategory | null, osmRef?: string) => void
  /**
   * Takes the new place on its way to the map of `country` (upper case), opened for it: its pin and what is typed
   * stay; a place only offered there gets its pin. Not a place being changed, which stays in its country.
   */
  follow: (country: string) => void
  /**
   * Saves the place, once its form is complete: adds it, or saves what changed. With the address found under its pin,
   * null when none is (yet) known.
   */
  save: (address: KnownAddress | null) => void
}

/** What becomes of a place once saved, from {@link usePlaceDraft}. */
export type PlaceDraftOutcomes = {
  /** A new place, added. */
  onAdded: (place: Place) => void
  /** A place changed, as saved. */
  onEdited: (place: Place) => void
  /** A place being changed was deleted elsewhere meanwhile. */
  onGone: (id: string) => void
}

/**
 * Adds a place to the user's library on the map of `country` (upper case): offered at a point, placed, named, then
 * saved. Or changes one: its form first, its pin moved if need be, and only what changed saved. `outcomes` tells
 * what became of it. Opening another country drops the place on its way, unless it follows there.
 */
export function usePlaceDraft(country: string, outcomes: PlaceDraftOutcomes): PlaceDraftControls {
  const [current, setCurrent] = useState<{ country: string; draft: PlaceDraft } | null>(null)
  const draft = current?.country === country ? current.draft : null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<PlaceSaveError | null>(null)
  const [discarding, setDiscarding] = useState(false)

  const update = (next: PlaceDraft | null) => {
    setCurrent(next === null ? null : { country, draft: next })
    setError(null)
    setDiscarding(false)
  }

  const cancel = () => {
    const placed = placedDraft(draft)
    if (discarding) {
      setDiscarding(false)
    } else if (placed === null || !hasInput(placed)) {
      update(null)
    } else {
      // Asked on the form, which shows what would be lost.
      update({ ...placed, step: 'form' })
      setDiscarding(true)
    }
  }

  // Nothing changed: the form just closes.
  // The changes of the form, then its hours on their own route: set by hand, or forgotten to look them up again.
  const saveChanges = (place: Place, changes: PlaceUpdate, hours: HoursChoice | null) => {
    if (Object.keys(changes).length === 0 && hours === null) {
      update(null)
      return
    }
    setSaving(true)
    void (async () => {
      let result: Awaited<ReturnType<typeof updatePlace>> = { ok: true, place }
      if (Object.keys(changes).length > 0) {
        result = await updatePlace(place.id, changes)
      }
      if (result.ok && hours !== null) {
        result = hours === 'osm' ? await deletePlaceHours(place.id) : await setPlaceHours(place.id, hours)
      }
      setSaving(false)
      if (result.ok) {
        setCurrent(null)
        outcomes.onEdited(result.place)
      } else if (result.error === 'gone') {
        setCurrent(null)
        outcomes.onGone(place.id)
      } else {
        setError(result.error)
      }
    })()
  }

  return {
    draft,
    saving,
    error,
    ask: (position, point) => update({ step: 'asking', position, point }),
    cancel,
    discarding,
    discard: () => update(null),
    keepEditing: () => setDiscarding(false),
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
        update({ ...draft, step })
      }
    },
    edit: (fields) => {
      if (draft?.step === 'form') {
        update({ ...draft, fields: { ...draft.fields, ...fields } })
      }
    },
    follow: (next) => {
      const placed = placedDraft(draft)
      if (draft?.step === 'asking') {
        // Offered on the neighbor's land: its pin goes there straight away.
        setCurrent({ country: next, draft: { step: 'position', position: draft.position, fields: EMPTY_FIELDS } })
      } else if (placed !== null && placed.editing === undefined) {
        setCurrent({ country: next, draft: placed })
      }
    },
    startFound: (position, name, category, osmRef) => {
      const found = { ...EMPTY_FIELDS, name, category }
      update({ step: 'position', position, fields: found, found, ...(osmRef === undefined ? {} : { osmRef }) })
    },
    startEdit: (place) =>
      update({
        step: 'form',
        position: { longitude: place.longitude, latitude: place.latitude },
        fields: fieldsOf(place),
        editing: place,
      }),
    save: (address) => {
      if (draft?.step !== 'form' || saving) {
        return
      }
      const { position, fields, editing, osmRef } = draft
      const name = fields.name.trim()
      if (name === '' || fields.category === null) {
        return
      }
      if (editing !== undefined) {
        saveChanges(editing, placeChanges(editing, fields, position, address), hoursChange(editing, fields.hours))
        return
      }
      const { price, paymentMethods, website, phone, notes } = detailsOf(fields)
      setSaving(true)
      void createPlace({
        country,
        name,
        category: fields.category,
        mustDo: fields.mustDo,
        latitude: position.latitude,
        longitude: position.longitude,
        ...(address === null ? {} : { address: address.label, ...(address.city === '' ? {} : { city: address.city }) }),
        ...price,
        ...(paymentMethods.length === 0 ? {} : { paymentMethods }),
        ...(website === '' ? {} : { website }),
        ...(phone === '' ? {} : { phone }),
        ...(notes === '' ? {} : { notes }),
        ...(osmRef === undefined ? {} : { osmRef }),
      }).then(async (result) => {
        // Hours typed in the grid, set once the place exists: a failure leaves them to OpenStreetMap.
        const hours = hoursChange(undefined, fields.hours)
        const withHours = result.ok && Array.isArray(hours) ? await setPlaceHours(result.place.id, hours) : null
        setSaving(false)
        if (result.ok) {
          setCurrent(null)
          outcomes.onAdded(withHours?.ok === true ? withHours.place : result.place)
        } else {
          setError(result.error)
        }
      })
    },
  }
}
