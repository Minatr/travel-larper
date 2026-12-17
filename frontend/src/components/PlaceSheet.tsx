import { Check, ChevronLeft, CircleAlert, Copy, MapPin, Pencil, Star } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useCopyToClipboard } from '../hooks/useCopyToClipboard.ts'
import type { PlaceSheetControls } from '../hooks/usePlaceSheet.ts'
import { OUTLINE_BUTTON, PRINTED_LABEL } from '../lib/paperStyles.ts'
import { shownCategory } from '../lib/placeCategories.ts'
import { formatDegrees } from '../lib/placeDraft.ts'
import { cn } from '../lib/utils.ts'
import type { Place } from '../models/place.ts'
import { PlaceDetails } from './PlaceDetails.tsx'
import { PlaceDot } from './PlaceIcon.tsx'
import { Button } from './ui/button.tsx'

/** Characters of the place's id in its decorative barcode: enough to tell two tags apart at a glance. */
const BARCODE_ID_CHARACTERS = 3

/**
 * The top of a place's sheet, in place of the country's in the panel: the way back to "My places", where the big black
 * button to the globe was (a hand goes there by habit), the "must-do" star, the category and the name. Folded on a
 * phone, the drawer still shows it.
 */
export function PlaceSheetHeader({ place, sheet }: { place: Place; sheet: PlaceSheetControls }) {
  const { t, i18n } = useTranslation()
  const latitude = `${formatDegrees(place.latitude, i18n.language)}° ${t(place.latitude < 0 ? 'placeDraft.ask.south' : 'placeDraft.ask.north')}`
  const longitude = `${formatDegrees(place.longitude, i18n.language)}° ${t(place.longitude < 0 ? 'placeDraft.ask.west' : 'placeDraft.ask.east')}`
  const coordinates = `${latitude} · ${longitude}`
  return (
    <div className="@container">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={sheet.close}
          className="flex min-h-11 items-center gap-1.5 rounded-[10px] border-2 border-primary py-1 pr-4 pl-2.5 text-sm font-semibold hover:bg-card-foreground/8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ChevronLeft aria-hidden className="size-5" />
          {t('placeSheet.back')}
        </button>
        {/*
         * Printed like a luggage tag's (Code 39: the asterisks start and stop it), from the place's id. Only where it
         * fits whole between the two buttons: a barcode cut off looks broken.
         */}
        <span
          aria-hidden
          className="hidden min-w-0 flex-1 text-center font-barcode text-base leading-none whitespace-nowrap text-ink @[16rem]:block @[19rem]:text-xl @[22rem]:text-[1.75rem]"
        >
          *{place.id.slice(0, BARCODE_ID_CHARACTERS).toUpperCase()}*
        </span>
        <button
          type="button"
          aria-pressed={place.mustDo}
          aria-label={t('places.mustDo')}
          onClick={() => sheet.toggle('mustDo')}
          className="-mr-1.5 grid size-11 place-items-center rounded-[10px] hover:bg-card-foreground/8"
        >
          <Star aria-hidden className={cn('size-5', place.mustDo && 'fill-current')} />
        </button>
      </div>
      {/* Printed like a ticket: the category, and where the place lies. */}
      <p className={cn(PRINTED_LABEL, 'mt-3 flex items-center gap-2')}>
        <PlaceDot category={place.category} small />
        {t(`places.category.${shownCategory(place.category)}`)}
        <span className="ml-auto tracking-[0.08em] tabular-nums">{coordinates}</span>
      </p>
      <h2 className="tag-title mt-1 line-clamp-2 text-[1.75rem] leading-[0.95] [overflow-wrap:anywhere]">
        {place.name}
      </h2>
      {/* The tear line of a ticket, between its stub and the rest. */}
      <div aria-hidden className="mt-3.5 border-t-2 border-dashed border-card-foreground/20" />
    </div>
  )
}

/**
 * The rest of a place's sheet, in the panel's body: "visited" saved at once, its details (PlaceDetails), the way to
 * change it (`onEdit`), and its deletion after a confirmation.
 * Only what is filled in shows.
 */
export function PlaceSheet({
  place,
  sheet,
  onEdit,
}: {
  place: Place
  sheet: PlaceSheetControls
  onEdit: (place: Place) => void
}) {
  const { t } = useTranslation()
  const [confirming, setConfirming] = useState(false)

  return (
    <div className="pt-1">
      {place.address !== undefined && <AddressLine address={place.address} />}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[0.9375rem] font-semibold">
        <input
          type="checkbox"
          checked={place.visited}
          onChange={() => sheet.toggle('visited')}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-md border-2 border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
        >
          {place.visited && <Check className="size-4" strokeWidth={3} />}
        </span>
        {t('placeSheet.visited')}
      </label>

      <PlaceDetails place={place} />

      <Button className="mt-3 min-h-11 w-full" onClick={() => onEdit(place)}>
        <Pencil aria-hidden />
        {t('placeSheet.edit')}
      </Button>

      {sheet.error !== null && (
        <p role="alert" className="mt-2 flex gap-2 text-[0.8125rem] text-destructive">
          <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />
          {t(sheet.error === 'save' ? 'placeSheet.saveFailed' : 'placeSheet.deleteFailed')}
        </p>
      )}

      {confirming ? (
        <div
          role="group"
          aria-label={t('placeSheet.confirmTitle', { name: place.name })}
          className="mt-4 rounded-lg bg-card-foreground/6 p-3"
        >
          <p className="text-sm font-semibold">{t('placeSheet.confirmTitle', { name: place.name })}</p>
          <p className="mt-0.5 text-[0.8125rem] text-card-muted-foreground">{t('placeSheet.confirmText')}</p>
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className={OUTLINE_BUTTON} onClick={() => setConfirming(false)}>
              {t('placeSheet.keep')}
            </Button>
            <Button
              variant="destructive"
              aria-disabled={sheet.removing}
              className="min-h-11 flex-1 bg-destructive aria-disabled:opacity-60 dark:bg-destructive"
              onClick={sheet.remove}
            >
              {t('placeSheet.delete')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-1 text-center">
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="min-h-10 px-2 text-[0.8125rem] font-semibold text-destructive underline underline-offset-2"
          >
            {t('placeSheet.deletePlace')}
          </button>
        </div>
      )}
    </div>
  )
}

// A place's address, with a button to copy it: for a taxi, a GPS, a message.
function AddressLine({ address }: { address: string }) {
  const { t } = useTranslation()
  const { copy, copied } = useCopyToClipboard()
  return (
    <div className="mb-2 flex items-start gap-2 text-sm">
      <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-card-muted-foreground" />
      <p className="min-w-0 flex-1 select-text [overflow-wrap:anywhere]">{address}</p>
      <button
        type="button"
        onClick={() => copy(address)}
        aria-label={t(copied ? 'placeSheet.copied' : 'placeSheet.copyAddress')}
        title={t(copied ? 'placeSheet.copied' : 'placeSheet.copyAddress')}
        className="-my-2.5 -mr-2 grid size-10 shrink-0 place-items-center rounded-[10px] hover:bg-card-foreground/8"
      >
        {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
      </button>
    </div>
  )
}
