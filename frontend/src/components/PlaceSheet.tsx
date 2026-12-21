import {
  ArrowUpRight,
  Banknote,
  Beer,
  Check,
  ChevronLeft,
  CircleAlert,
  Coffee,
  Compass,
  Copy,
  ExternalLink,
  Landmark,
  type LucideIcon,
  MapPin,
  Navigation,
  Pencil,
  Pill,
  ShoppingCart,
  Star,
  Trees,
  Utensils,
} from 'lucide-react'
import { type CSSProperties, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useCopyToClipboard } from '../hooks/useCopyToClipboard.ts'
import type { PlaceSheetControls } from '../hooks/usePlaceSheet.ts'
import { directionsUrl, EXPLORE_KINDS, type ExploreKind, searchAroundUrl } from '../lib/googleMaps.ts'
import { PILL } from '../lib/panelPopup.ts'
import { OUTLINE_BUTTON } from '../lib/paperStyles.ts'
import { PLACE_ICON_COLOR, categoryColor, shownCategory } from '../lib/placeCategories.ts'
import { PLACE_ICONS } from '../lib/placeIcons.ts'
import { cn } from '../lib/utils.ts'
import type { Place } from '../models/place.ts'
import { PanelMenu } from './PanelPopup.tsx'
import { PlaceDetails } from './PlaceDetails.tsx'
import { Button } from './ui/button.tsx'

/**
 * The top of a place's sheet, in place of the country's in the panel: a band in the category's color with the way back
 * to "My places", "visited" and the "must-do" star, the category's badge astride its edge, then the name and the
 * address. Folded drawer or not, it always shows.
 */
export function PlaceSheetHeader({ place, sheet }: { place: Place; sheet: PlaceSheetControls }) {
  const { t } = useTranslation()
  const Icon = PLACE_ICONS[shownCategory(place.category)]
  const category = t(`places.category.${shownCategory(place.category)}`)
  return (
    <div style={{ '--cat': categoryColor(place.category) } as CSSProperties}>
      {/*
       * The band spans the panel to its edges: on a phone, up over the drawer's handle, whose taps go through it
       * (pointer-events-none) except on its buttons.
       */}
      <div className="pointer-events-none relative -mx-3.5 flex h-20 items-start gap-2 rounded-t-2xl bg-(--cat) px-3 pt-2 text-card-foreground max-sm:-mt-7 max-sm:h-[6.75rem] max-sm:pt-7 sm:-mt-3 sm:rounded-t-xl">
        {/* The drawer's handle, drawn again on the band that covers it. */}
        <span
          aria-hidden
          className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-card-foreground/30 sm:hidden"
        />
        <button
          type="button"
          onClick={sheet.close}
          aria-label={t('placeSheet.back')}
          title={t('placeSheet.back')}
          className="pointer-events-auto grid size-10 shrink-0 place-items-center rounded-[10px] border-2 border-card-foreground hover:bg-card-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <button
          type="button"
          aria-pressed={place.visited}
          onClick={() => sheet.toggle('visited')}
          className={cn(
            'pointer-events-auto mt-0.5 ml-auto flex h-9 shrink-0 items-center gap-1.5 rounded-full border-2 border-card-foreground pr-3 pl-2 text-[0.8125rem] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            place.visited ? 'bg-card-foreground text-(--cat)' : 'hover:bg-card-foreground/10',
          )}
        >
          {place.visited ? (
            <Check aria-hidden className="size-4" strokeWidth={3} />
          ) : (
            <span aria-hidden className="size-4 rounded-full border-2 border-current" />
          )}
          {t('placeSheet.visited')}
        </button>
        <button
          type="button"
          aria-pressed={place.mustDo}
          aria-label={t('places.mustDo')}
          title={t('places.mustDo')}
          onClick={() => sheet.toggle('mustDo')}
          className="pointer-events-auto -mr-1 grid size-10 shrink-0 place-items-center rounded-[10px] hover:bg-card-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Star aria-hidden className={cn('size-5', place.mustDo && 'fill-current')} />
        </button>
      </div>
      {/* Pulled up astride the band's edge, over it (relative, as the band is). */}
      <div className="relative -mt-[35px]">
        <div className="flex flex-col items-center pt-[5px] text-center">
          {/* The category's badge, as on its pin, cut out of the paper around it. */}
          <span
            role="img"
            aria-label={category}
            title={category}
            className="grid size-[58px] shrink-0 place-items-center rounded-full bg-(--cat) shadow-[0_0_0_5px_var(--color-card)]"
          >
            <Icon aria-hidden color={PLACE_ICON_COLOR} strokeWidth={2.2} className="size-7" />
          </span>
          <h2 className="tag-title mt-1 line-clamp-2 max-w-full text-[1.875rem] leading-[0.95] text-balance [overflow-wrap:anywhere]">
            {place.name}
          </h2>
          {place.address !== undefined && <AddressLine address={place.address} />}
          {/* The tear line of a ticket, between its stub and the rest. */}
          <div aria-hidden className="mt-3 w-full border-t-2 border-dashed border-card-foreground/20" />
        </div>
      </div>
    </div>
  )
}

/**
 * The rest of a place's sheet, in the panel's body: its details (PlaceDetails), the way to change it (`onEdit`), the
 * way there and what lies around it in Google Maps, and its deletion after a confirmation.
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
    <div>
      <PlaceDetails place={place} sheet={sheet} />

      <Button className="mt-3 min-h-11 w-full" onClick={() => onEdit(place)}>
        <Pencil aria-hidden />
        {t('placeSheet.edit')}
      </Button>
      <GoogleMapsLinks place={place} />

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

// Each kind of places to look for around a place, with its icon.
const EXPLORE_ICONS = {
  restaurants: Utensils,
  cafes: Coffee,
  bars: Beer,
  supermarkets: ShoppingCart,
  pharmacies: Pill,
  atms: Banknote,
  museums: Landmark,
  parks: Trees,
} as const satisfies Record<ExploreKind, LucideIcon>

// Opened in a new tab: the app stays where it was.
const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' } as const

/**
 * "Go there" and "Explore around", in Google Maps: the way to the place from where the user is, and the kinds of
 * places to look for around it, in a {@link PanelMenu} as the list's menus, each opening its own search (Google Maps
 * searches one text at a time). An arrow out on each says it leaves for Google Maps.
 */
function GoogleMapsLinks({ place }: { place: Place }) {
  const { t } = useTranslation()
  const [exploring, setExploring] = useState(false)
  return (
    <div className="mt-2 flex gap-2">
      <Button asChild variant="outline" className={OUTLINE_BUTTON}>
        <a href={directionsUrl(place)} {...NEW_TAB}>
          <Navigation aria-hidden />
          {t('placeSheet.goThere')}
          <ArrowUpRight aria-hidden className="text-card-muted-foreground" />
        </a>
      </Button>
      <PanelMenu
        open={exploring}
        onOpenChange={setExploring}
        title={t('placeSheet.explore')}
        widthClassName="w-72"
        anchorClassName="flex flex-1"
        trigger={
          <Button variant="outline" className={cn(OUTLINE_BUTTON, 'data-[state=open]:bg-card-foreground/8')}>
            <Compass aria-hidden />
            {t('placeSheet.explore')}
          </Button>
        }
      >
        <p className="mb-2.5 flex items-start gap-1.5 text-xs text-card-muted-foreground">
          <ExternalLink aria-hidden className="mt-px size-3.5 shrink-0" />
          {t('placeSheet.exploreHint', { name: place.name })}
        </p>
        <ul aria-label={t('placeSheet.exploreLabel')} className="flex flex-wrap gap-1.5">
          {EXPLORE_KINDS.map((kind) => {
            const Icon = EXPLORE_ICONS[kind]
            return (
              <li key={kind}>
                <a
                  href={searchAroundUrl(t(`placeSheet.exploreKinds.${kind}.query`), place)}
                  {...NEW_TAB}
                  className={cn(PILL, 'pr-2 hover:bg-card-foreground/8')}
                >
                  <Icon aria-hidden className="size-4" />
                  {t(`placeSheet.exploreKinds.${kind}.label`)}
                  <ArrowUpRight aria-hidden className="size-3.5 text-card-muted-foreground" />
                </a>
              </li>
            )
          })}
        </ul>
      </PanelMenu>
    </div>
  )
}

// A place's address, centered under its name, with a button to copy it: for a taxi, a GPS, a message.
function AddressLine({ address }: { address: string }) {
  const { t } = useTranslation()
  const { copy, copied } = useCopyToClipboard()
  return (
    <p className="mt-0.5 max-w-full text-[0.8125rem] text-balance text-card-muted-foreground select-text [overflow-wrap:anywhere]">
      <MapPin aria-hidden className="mr-1 inline size-3.5 align-[-2px]" />
      {address}
      <button
        type="button"
        onClick={() => copy(address)}
        aria-label={t(copied ? 'placeSheet.copied' : 'placeSheet.copyAddress')}
        title={t(copied ? 'placeSheet.copied' : 'placeSheet.copyAddress')}
        className="-my-2 ml-0.5 inline-grid size-8 place-items-center rounded-[8px] align-middle text-card-foreground hover:bg-card-foreground/8"
      >
        {copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
      </button>
    </p>
  )
}
