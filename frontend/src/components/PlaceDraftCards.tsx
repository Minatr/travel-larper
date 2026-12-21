import { ArrowRight, Check, CircleAlert, Hand, Hourglass, MapPin, Move, X } from 'lucide-react'
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../hooks/useAuth.ts'
import type { PinAddress } from '../hooks/usePlaceAddress.ts'
import { hasMap } from '../lib/countryCode.ts'
import { countryName } from '../lib/countryName.ts'
import { OUTLINE_BUTTON, PAPER_CARD, PRINTED_LABEL } from '../lib/paperStyles.ts'
import type { PlaceArea } from '../lib/placeArea.ts'
import { formatDegrees, type Position } from '../lib/placeDraft.ts'
import { isTouchScreen } from '../lib/screen.ts'
import { cn } from '../lib/utils.ts'
import { FlaggedCountry } from './Flag.tsx'
import { SignInInvite } from './SignInInvite.tsx'
import { Button } from './ui/button.tsx'

/** Width of the offer to add a place, in pixels: kept whole on the screen, clear of its edges by 8 px. */
const ASK_CARD_WIDTH_PX = 272
const ASK_CARD_MARGIN_PX = 8
/** Above that point from the map's top, the offer opens below the point instead of above it. */
const ASK_BELOW_UNDER_PX = 200
/** Room between the point and the offer, in pixels: the card's tip reaches across most of it. */
const ASK_GAP_PX = 16
/** How close the tip may come to the card's rounded corners, in pixels. */
const TIP_MARGIN_PX = 18

/**
 * "Add a place here?", pointing at `point` on the map (in pixels), after a right click or a long press: a ring marks
 * the spot, the card's tip points at it, and the spot's coordinates are printed on the card. On the land of a
 * `neighbor` that has a map, it offers to open that map instead. A visitor is invited to log in instead, and an account
 * not active is told why it cannot.
 */
export function PlaceAskCard({
  point,
  position,
  neighbor = null,
  onAdd,
  onOpenNeighbor,
  onClose,
}: {
  point: { x: number; y: number }
  position: Position
  neighbor?: string | null
  onAdd: () => void
  onOpenNeighbor: (code: string) => void
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const { state: auth } = useAuth()
  const cardRef = useRef<HTMLDivElement>(null)
  const firstButtonRef = useRef<HTMLButtonElement>(null)
  // Where the tip sits along the card: under the point, even when the card is pushed back from the screen's edge.
  const [tipLeft, setTipLeft] = useState(ASK_CARD_WIDTH_PX / 2)
  useLayoutEffect(() => {
    const card = cardRef.current
    if (card !== null) {
      const fromCard = point.x - card.offsetLeft
      setTipLeft(Math.min(Math.max(fromCard, TIP_MARGIN_PX), ASK_CARD_WIDTH_PX - TIP_MARGIN_PX))
    }
  }, [point])
  // For the keyboard: the answer is one Tab away, and Escape closes it (CountryPage).
  useEffect(() => {
    firstButtonRef.current?.focus()
  }, [point])

  const half = ASK_CARD_WIDTH_PX / 2 + ASK_CARD_MARGIN_PX
  const below = point.y < ASK_BELOW_UNDER_PX
  const style: CSSProperties = {
    width: ASK_CARD_WIDTH_PX,
    // Its left edge, kept on the screen: the card is centered on the point, unless that would cross an edge.
    left: `clamp(${ASK_CARD_MARGIN_PX}px, ${point.x - ASK_CARD_WIDTH_PX / 2}px, calc(100% - ${half * 2 - ASK_CARD_MARGIN_PX}px))`,
    top: below ? point.y + ASK_GAP_PX : point.y - ASK_GAP_PX,
    transform: below ? undefined : 'translateY(-100%)',
  }
  const latitude = `${formatDegrees(position.latitude, i18n.language)}° ${t(position.latitude < 0 ? 'placeDraft.ask.south' : 'placeDraft.ask.north')}`
  const longitude = `${formatDegrees(position.longitude, i18n.language)}° ${t(position.longitude < 0 ? 'placeDraft.ask.west' : 'placeDraft.ask.east')}`

  const locked = auth.status !== 'authenticated' || auth.user.status !== 'active'
  const title =
    neighbor === null
      ? t('placeDraft.ask.title')
      : t('placeDraft.ask.neighborLabel', { name: countryName(neighbor, i18n.language) })
  let body
  if (!locked) {
    body = (
      <>
        {neighbor === null ? (
          <p className="font-semibold">{title}</p>
        ) : (
          <>
            <p className="text-[0.8125rem] text-card-muted-foreground">{t('placeDraft.ask.neighbor')}</p>
            <FlaggedCountry code={neighbor} className="mt-1" />
          </>
        )}
        <div className="mt-3 flex gap-2">
          <Button ref={firstButtonRef} variant="outline" className={OUTLINE_BUTTON} onClick={onClose}>
            {t('placeDraft.ask.no')}
          </Button>
          {neighbor === null ? (
            <Button className="min-h-11 flex-1" onClick={onAdd}>
              {t('placeDraft.ask.yes')}
            </Button>
          ) : (
            <Button className="min-h-11 flex-[1.6]" onClick={() => onOpenNeighbor(neighbor)}>
              {t('placeDraft.position.openNeighbor')}
              <ArrowRight aria-hidden className="text-ink" />
            </Button>
          )}
        </div>
      </>
    )
  } else {
    body = <LockedPlacesNotice />
  }

  return (
    <>
      {/* The spot pressed, in the selection's turquoise: where the pin will appear. */}
      <span
        aria-hidden
        style={{ left: point.x, top: point.y }}
        className="pointer-events-none absolute z-20 size-3.5 -translate-1/2 rounded-full border-[3px] border-selection bg-selection/30 shadow-[0_0_0_4px_rgb(45_212_191/0.25)]"
      />
      <div ref={cardRef} role="dialog" aria-label={title} style={style} className={cn(PAPER_CARD, 'absolute z-20')}>
        {/* The tip: a square turned on its corner, half hidden under the card. */}
        <span
          aria-hidden
          style={{ left: tipLeft }}
          className={cn(
            'absolute size-3.5 -translate-x-1/2 rotate-45 bg-card',
            below ? '-top-1.5 rounded-tl-[3px]' : '-bottom-1.5 rounded-br-[3px]',
          )}
        />
        <div className="relative mb-1.5 flex items-center gap-2">
          <p className={cn(PRINTED_LABEL, 'flex flex-1 items-center gap-1.5 tabular-nums')}>
            <MapPin aria-hidden className="size-3" />
            <span>
              {latitude} · {longitude}
            </span>
          </p>
          {locked && (
            <button
              ref={firstButtonRef}
              type="button"
              aria-label={t('placeDraft.close')}
              onClick={onClose}
              className="-my-2 -mr-2 grid size-9 place-items-center rounded-lg hover:bg-card-foreground/8"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <div className="relative">{body}</div>
      </div>
    </>
  )
}

/**
 * The "Position" step's card, at the bottom of the map: drag the pin if needed, then confirm. Not where the pin cannot
 * go (`area`, null while checked): on another country's land, which offers to open that country's map (with
 * `onOpenNeighbor`: not for a place being changed, which stays in its country), or at sea too far out.
 */
export function PlacePositionCard({
  area,
  address,
  onCancel,
  onConfirm,
  onOpenNeighbor = null,
}: {
  area: PlaceArea | null
  /** The address under the pin, to check it. */
  address: PinAddress
  onCancel: () => void
  onConfirm: () => void
  onOpenNeighbor?: ((code: string) => void) | null
}) {
  const { t } = useTranslation()
  const blocked = area?.kind !== 'inside'
  // A neighbor with a map: not a mistake, its map is the way on.
  const neighbor = area?.kind === 'otherCountry' && hasMap(area.code) && onOpenNeighbor !== null ? area.code : null
  return (
    <div
      data-covers-map
      className={cn(
        PAPER_CARD,
        'absolute inset-x-2.5 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-20',
        'sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:w-[440px] sm:-translate-x-1/2',
      )}
    >
      {neighbor !== null ? (
        <div role="status">
          <p className="text-[0.8125rem] text-card-muted-foreground">{t('placeDraft.position.otherCountry')}</p>
          <FlaggedCountry code={neighbor} className="mt-1" />
          <p className="mt-1 text-[0.8125rem] text-card-muted-foreground">{t('placeDraft.position.openHint')}</p>
        </div>
      ) : area?.kind === 'otherCountry' ? (
        <div role="alert">
          <p className="flex gap-2 font-semibold text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t('placeDraft.position.otherCountry')}
          </p>
          <FlaggedCountry code={area.code} className="mt-1" />
        </div>
      ) : area?.kind === 'tooFar' ? (
        <p role="alert" className="flex gap-2 font-semibold text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t('placeDraft.position.tooFar')}
        </p>
      ) : (
        <p className="font-semibold">{t('placeDraft.position.hint')}</p>
      )}
      <PinAddressLine address={address} />
      <div className="mt-3 flex gap-2">
        <Button variant="outline" className={OUTLINE_BUTTON} onClick={onCancel}>
          {t('placeDraft.cancel')}
        </Button>
        {neighbor !== null && onOpenNeighbor !== null ? (
          <Button className="min-h-11 flex-[1.6]" onClick={() => onOpenNeighbor(neighbor)}>
            {t('placeDraft.position.openNeighbor')}
            <ArrowRight aria-hidden className="text-ink" />
          </Button>
        ) : (
          <Button
            aria-disabled={blocked}
            className="min-h-11 flex-[1.6] aria-disabled:opacity-50"
            onClick={() => {
              if (!blocked) {
                onConfirm()
              }
            }}
          >
            {t('placeDraft.position.confirm')}
            <ArrowRight aria-hidden className="text-ink" />
          </Button>
        )}
      </div>
    </div>
  )
}

/** The address under the pin, "Near: rue Mercière, Lyon", once known; nothing when none is. */
export function PinAddressLine({ address }: { address: PinAddress }) {
  const { t } = useTranslation()
  if (address.kind === 'none') {
    return null
  }
  return (
    <p aria-live="polite" className="mt-1 flex items-center gap-1.5 text-[0.8125rem] text-card-muted-foreground">
      <MapPin aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">
        {address.kind === 'found'
          ? t('placeDraft.address', { address: address.label })
          : t('placeDraft.addressLoading')}
      </span>
    </p>
  )
}

const PICKING_TEXT = {
  place: { mouse: 'placeSearch.pickingMouse', touch: 'placeSearch.pickingTouch' },
  point: { mouse: 'places.sort.pickingMouse', touch: 'places.sort.pickingTouch' },
} as const

/**
 * While waiting for a point, for a place or for the nearest places to be counted from (`target`): where to click, and
 * how to give up. Under the search bar.
 */
export function PlacePickingBanner({ target, onCancel }: { target: 'place' | 'point'; onCancel: () => void }) {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      className={cn(
        PAPER_CARD,
        'absolute inset-x-2.5 top-[calc(4.5rem+env(safe-area-inset-top,0px))] z-20 flex items-center gap-2.5 py-1.5 pr-1.5 text-sm font-semibold',
        'sm:inset-x-auto sm:top-[4.75rem] sm:left-[328px] 2xl:left-[368px]',
      )}
    >
      <Hand aria-hidden className="size-4 shrink-0" />
      <span className="flex-1">{t(PICKING_TEXT[target][isTouchScreen() ? 'touch' : 'mouse'])}</span>
      <button
        type="button"
        onClick={onCancel}
        className="min-h-10 rounded-lg px-2.5 underline underline-offset-2 hover:bg-card-foreground/8"
      >
        {t('placeDraft.cancel')}
      </button>
    </div>
  )
}

/**
 * On a phone, once the point the nearest places are counted from is picked: it can be dragged into place, and the
 * list waits for it. Where the picking banner was.
 */
export function PointAdjustBanner({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      className={cn(
        PAPER_CARD,
        'absolute inset-x-2.5 top-[calc(4.5rem+env(safe-area-inset-top,0px))] z-20 flex items-center gap-2.5 py-1.5 pr-1.5 text-sm font-semibold',
      )}
    >
      <Move aria-hidden className="size-4 shrink-0" />
      <span className="flex-1">{t('places.sort.adjust')}</span>
      <Button className="min-h-10" onClick={onDone}>
        {t('places.sort.showPlaces')}
      </Button>
    </div>
  )
}

/** A short message over the map, once a place is added or deleted: under the search bar, or at the bottom. */
export function FlashMessage({ message }: { message: string }) {
  return (
    <p
      role="status"
      className={cn(
        PAPER_CARD,
        'absolute top-[calc(4.5rem+env(safe-area-inset-top,0px))] left-1/2 z-20 flex max-w-[calc(100%-1.25rem)] -translate-x-1/2 items-center gap-2 px-4 py-2.5 text-sm font-semibold',
        // On a computer, at the bottom: the top holds the panel and the search bar.
        'sm:top-auto sm:bottom-6',
      )}
    >
      <Check aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{message}</span>
    </p>
  )
}

/**
 * Why places cannot be kept here, in a few lines for the small cards over the map: a visitor is invited to log in, an
 * account not active is told why. Nothing for an active account.
 */
export function LockedPlacesNotice() {
  const { t } = useTranslation()
  const { state: auth } = useAuth()
  if (auth.status !== 'authenticated') {
    return <SignInInvite message={t('places.invite')} compact />
  }
  const { status } = auth.user
  if (status === 'active') {
    return null
  }
  const Icon = status === 'pending' ? Hourglass : CircleAlert
  return (
    <p className="flex items-center gap-2.5 text-[0.8125rem]">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-card-foreground/8">
        <Icon aria-hidden className="size-4" />
      </span>
      {t(`places.inactive.${status === 'pending' || status === 'refused' ? status : 'suspended'}`)}
    </p>
  )
}
