import { ChevronLeft, CircleAlert, Move, Star, X } from 'lucide-react'
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useOsmInfo } from '../hooks/useOsmInfo.ts'
import type { PinAddress } from '../hooks/usePlaceAddress.ts'
import type { PlaceDraftControls } from '../hooks/usePlaceDraft.ts'
import { OUTLINE_BUTTON, PAPER_PANEL, PRINTED_LABEL } from '../lib/paperStyles.ts'
import { PLACE_CATEGORIES } from '../lib/placeCategories.ts'
import {
  duplicateOf,
  invalidDetail,
  missingFields,
  PLACE_NAME_MAX_LENGTH,
  type PlacedDraft,
  type PlaceDraft,
  osmTarget,
} from '../lib/placeDraft.ts'
import { cn } from '../lib/utils.ts'
import type { Place } from '../models/place.ts'
import { PinAddressLine } from './PlaceDraftCards.tsx'
import { FIELD, PlaceDetailsFields } from './PlaceDetailsFields.tsx'
import { PlaceDot } from './PlaceIcon.tsx'
import { Button } from './ui/button.tsx'

/** A choice on paper, turquoise once chosen (the selection's color). */
const CHOICE =
  'flex min-h-10 items-center gap-2 rounded-full border border-card-foreground/20 py-1 pr-3.5 pl-1 text-sm font-semibold aria-pressed:border-selection aria-pressed:bg-selection aria-pressed:text-selection-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

/**
 * The paper panel while a place is added, in place of the country's: at its "Position" step, only its title on a
 * computer (nothing on a phone, where the map needs the whole screen); then the form naming it. Among `places`, one it
 * seems to repeat is offered instead, opened by `onOpenPlace`.
 */
export function PlaceDraftPanel({
  country,
  draft,
  controls,
  places,
  address,
  onOpenPlace,
}: {
  /** The country of the map, upper case. */
  country: string
  draft: PlacedDraft
  controls: PlaceDraftControls
  places: readonly Place[]
  /** The address under the pin, recalled on the form. */
  address: PinAddress
  onOpenPlace: (place: Place) => void
}) {
  const { t } = useTranslation()
  const titleId = useId()
  const onForm = draft.step === 'form'
  const editing = draft.editing !== undefined
  // A new place goes back from its form to its position, then out; a place being changed, from its position to its
  // form, then out to its sheet.
  const back = onForm === editing ? controls.cancel : () => controls.goTo(onForm ? 'position' : 'form')

  return (
    <section
      data-covers-map
      aria-labelledby={titleId}
      className={cn(PAPER_PANEL, 'max-h-[85dvh] sm:max-h-[calc(100dvh-2rem)]', !onForm && 'hidden sm:flex')}
    >
      <div className="flex items-center gap-1 px-2 pt-3">
        <IconButton label={t('placeDraft.back')} onClick={back}>
          <ChevronLeft aria-hidden className="size-5" />
        </IconButton>
        <p className={cn(PRINTED_LABEL, 'flex-1')}>{t(editing ? 'placeDraft.editPlace' : 'placeDraft.newPlace')}</p>
        <IconButton label={t('placeDraft.cancel')} onClick={controls.cancel}>
          <X aria-hidden className="size-5" />
        </IconButton>
      </div>
      <div className="px-3.5 pb-3.5">
        <h2 id={titleId} className="tag-title text-[1.75rem] leading-[0.95]">
          {onForm ? t('placeDraft.form.title') : t('placeDraft.position.title')}
        </h2>
        {onForm && <PinAddressLine address={address} />}
      </div>
      {onForm && (
        <PlaceForm
          country={country}
          draft={draft}
          controls={controls}
          places={places}
          address={address}
          onOpenPlace={onOpenPlace}
        />
      )}
    </section>
  )
}

function PlaceForm({
  country,
  draft,
  controls,
  places,
  address,
  onOpenPlace,
}: {
  country: string
  draft: PlaceDraft & { step: 'form' }
  controls: PlaceDraftControls
  places: readonly Place[]
  address: PinAddress
  onOpenPlace: (place: Place) => void
}) {
  const { t } = useTranslation()
  const { fields, editing } = draft
  const missing = missingFields(fields)
  const invalid = invalidDetail(fields)
  const osmInfo = useOsmInfo(osmTarget(draft))
  const duplicate = duplicateOf(places, fields.name, draft.position, editing?.id ?? null)
  // The name it was told about: saved again as is, the place goes; renamed, it is checked again.
  const [warnedName, setWarnedName] = useState<string | null>(null)
  const warned = duplicate !== null && warnedName === fields.name
  // Saved with the place when known by then: the pin's address is asked as soon as it is placed.
  const save = () => controls.save(address.kind === 'found' ? { label: address.label, city: address.city } : null)
  const nameId = useId()
  const missingId = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  // The name to type gets the focus; one already known does not on a touch screen, where the focus opens the keyboard
  // over the form for nothing.
  const focusName = useRef(fields.name.trim() === '' || window.matchMedia('(pointer: fine)').matches)
  useEffect(() => {
    if (focusName.current) {
      nameRef.current?.focus()
    }
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (invalid !== null) {
      return
    }
    if (duplicate !== null && !warned && missing === null) {
      setWarnedName(fields.name)
      return
    }
    save()
  }

  const openDuplicate = (place: Place) => {
    controls.discard()
    onOpenPlace(place)
  }

  return (
    <form
      onSubmit={submit}
      className="scrollbar-paper overflow-y-auto border-t border-card-foreground/12 px-3.5 pt-3 pb-3.5"
    >
      <label htmlFor={nameId} className={PRINTED_LABEL}>
        {t('placeDraft.form.name')}
      </label>
      <input
        ref={nameRef}
        id={nameId}
        value={fields.name}
        maxLength={PLACE_NAME_MAX_LENGTH}
        autoComplete="off"
        enterKeyHint="done"
        placeholder={t('placeDraft.form.namePlaceholder')}
        onChange={(event) => controls.edit({ name: event.target.value })}
        className={cn(FIELD, 'mt-1')}
      />

      <fieldset className="mt-3">
        <legend className={PRINTED_LABEL}>
          {t('placeDraft.form.category')}
          {draft.found?.category != null && fields.category === draft.found.category && (
            <span className="tracking-normal text-card-muted-foreground normal-case">
              {' '}
              · {t('placeDraft.form.guessed')}
            </span>
          )}
        </legend>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {PLACE_CATEGORIES.map(({ key }) => (
            <button
              key={key}
              type="button"
              aria-pressed={fields.category === key}
              onClick={() => controls.edit({ category: key })}
              className={CHOICE}
            >
              <PlaceDot category={key} small />
              {t(`places.category.${key}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-3">
        <legend className={PRINTED_LABEL}>
          {t('placeDraft.form.priority')}{' '}
          <span className="tracking-normal text-card-muted-foreground normal-case">
            · {t('placeDraft.form.optional')}
          </span>
        </legend>
        <button
          type="button"
          aria-pressed={fields.mustDo}
          onClick={() => controls.edit({ mustDo: !fields.mustDo })}
          className={cn(CHOICE, 'mt-1 pl-3')}
        >
          <Star aria-hidden className={cn('size-4', fields.mustDo && 'fill-current')} />
          {t('places.mustDo')}
        </button>
      </fieldset>

      <PlaceDetailsFields
        fields={fields}
        onEdit={controls.edit}
        country={country}
        invalid={invalid}
        newPlace={editing === undefined}
        osmInfo={osmInfo}
      />

      {draft.editing !== undefined && (
        <button
          type="button"
          onClick={() => controls.goTo('position')}
          className="mt-2 flex min-h-10 items-center gap-1.5 text-[0.8125rem] font-semibold underline underline-offset-2"
        >
          <Move aria-hidden className="size-4" />
          {t('placeDraft.form.movePin')}
        </button>
      )}

      {controls.error !== null && (
        <p role="alert" className="mt-4 flex gap-2 text-[0.8125rem] text-destructive">
          <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />
          {t(`placeDraft.error.${controls.error}`)}
        </p>
      )}
      {controls.discarding ? (
        <Question
          title={t(editing === undefined ? 'placeDraft.discard.title' : 'placeDraft.discard.editTitle')}
          text={t('placeDraft.discard.text')}
          no={{ label: t('placeDraft.discard.keep'), onClick: controls.keepEditing }}
          yes={{ label: t('placeDraft.discard.confirm'), onClick: controls.discard, destructive: true }}
        />
      ) : warned ? (
        <Question
          title={t('placeDraft.duplicate.title', { name: duplicate.name })}
          text={t('placeDraft.duplicate.text')}
          no={{ label: t('placeDraft.duplicate.open'), onClick: () => openDuplicate(duplicate) }}
          yes={{
            label: t(editing === undefined ? 'placeDraft.duplicate.add' : 'placeDraft.duplicate.save'),
            onClick: save,
          }}
        />
      ) : (
        <>
          {/* aria-disabled rather than disabled: the button stays reachable, and says what is missing. */}
          <Button
            type="submit"
            aria-disabled={missing !== null || invalid !== null || controls.saving}
            aria-describedby={missing === null ? undefined : missingId}
            className="mt-3.5 min-h-11 w-full aria-disabled:opacity-50"
          >
            {controls.saving
              ? t('placeDraft.form.saving')
              : t(draft.editing === undefined ? 'placeDraft.form.add' : 'placeDraft.form.save')}
          </Button>
          {missing !== null && (
            <p id={missingId} className="mt-1.5 text-center text-[0.8125rem] text-card-muted-foreground">
              {t(`placeDraft.form.missing.${missing}`)}
            </p>
          )}
        </>
      )}
    </form>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-[10px] hover:bg-card-foreground/8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      {children}
    </button>
  )
}

/**
 * A question at the bottom of the form, in place of its button: `yes` black (red when `destructive`), `no` outlined.
 * Scrolled into sight, on a phone's drawer as on a long form.
 */
function Question({
  title,
  text,
  no,
  yes,
}: {
  title: string
  text: string
  no: { label: string; onClick: () => void }
  yes: { label: string; onClick: () => void; destructive?: boolean }
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <div ref={ref} role="group" aria-label={title} className="mt-4 rounded-lg bg-card-foreground/6 p-3">
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-0.5 text-[0.8125rem] text-card-muted-foreground">{text}</p>
      <div className="mt-3 flex gap-2">
        <Button type="button" variant="outline" className={OUTLINE_BUTTON} onClick={no.onClick}>
          {no.label}
        </Button>
        <Button
          type="button"
          variant={yes.destructive === true ? 'destructive' : 'default'}
          className={cn('min-h-11 flex-1', yes.destructive === true && 'bg-destructive dark:bg-destructive')}
          onClick={yes.onClick}
        >
          {yes.label}
        </Button>
      </div>
    </div>
  )
}
