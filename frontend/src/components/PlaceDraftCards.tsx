import { ArrowRight, Check, CircleAlert, Hourglass, MapPin } from 'lucide-react'
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../hooks/useAuth.ts'
import { PAPER_CARD, PRINTED_LABEL } from '../lib/paperStyles.ts'
import { formatDegrees, type Position } from '../lib/placeDraft.ts'
import { cn } from '../lib/utils.ts'
import { SignInInvite } from './SignInInvite.tsx'
import { Button } from './ui/button.tsx'

/** Width of the offer to add a place, in pixels: kept whole on the screen, clear of its edges by 8 px. */
const ASK_CARD_WIDTH_PX = 248
const ASK_CARD_MARGIN_PX = 8
/** Above that point from the map's top, the offer opens below the point instead of above it. */
const ASK_BELOW_UNDER_PX = 200
/** Room between the point and the offer, in pixels: the card's tip reaches across most of it. */
const ASK_GAP_PX = 16
/** How close the tip may come to the card's rounded corners, in pixels. */
const TIP_MARGIN_PX = 18

/**
 * "Add a place here?", pointing at `point` on the map (in pixels), after a right click or a long press: a ring marks
 * the spot, the card's tip points at it, and the spot's coordinates are printed on the card. A visitor is invited to
 * log in instead, and an account not active is told why it cannot.
 */
export function PlaceAskCard({
  point,
  position,
  onAdd,
  onClose,
}: {
  point: { x: number; y: number }
  position: Position
  onAdd: () => void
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

  let body
  if (auth.status === 'authenticated' && auth.user.status === 'active') {
    body = (
      <>
        <p className="font-semibold">{t('placeDraft.ask.title')}</p>
        <div className="mt-3 flex gap-2">
          <Button ref={firstButtonRef} variant="outline" className={OUTLINE_BUTTON} onClick={onClose}>
            {t('placeDraft.ask.no')}
          </Button>
          <Button className="min-h-11 flex-1" onClick={onAdd}>
            {t('placeDraft.ask.yes')}
          </Button>
        </div>
      </>
    )
  } else {
    const status = auth.status === 'authenticated' ? auth.user.status : null
    body = (
      <>
        {status === null ? (
          <SignInInvite message={t('places.invite')} />
        ) : (
          <p className="flex gap-2.5 text-[0.8125rem]">
            {status === 'pending' ? (
              <Hourglass aria-hidden className="mt-px size-4 shrink-0" />
            ) : (
              <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />
            )}
            {t(`places.inactive.${status === 'pending' || status === 'refused' ? status : 'suspended'}`)}
          </p>
        )}
        <div className="mt-2 text-right">
          <button
            ref={firstButtonRef}
            type="button"
            onClick={onClose}
            className="min-h-9 px-1 text-[0.8125rem] font-semibold underline underline-offset-2"
          >
            {t('placeDraft.close')}
          </button>
        </div>
      </>
    )
  }

  return (
    <>
      {/* The spot pressed, in the selection's turquoise: where the pin will appear. */}
      <span
        aria-hidden
        style={{ left: point.x, top: point.y }}
        className="pointer-events-none absolute z-20 size-3.5 -translate-1/2 rounded-full border-[3px] border-selection bg-selection/30 shadow-[0_0_0_4px_rgb(45_212_191/0.25)]"
      />
      <div
        ref={cardRef}
        role="dialog"
        aria-label={t('placeDraft.ask.title')}
        style={style}
        className={cn(PAPER_CARD, 'absolute z-20')}
      >
        {/* The tip: a square turned on its corner, half hidden under the card. */}
        <span
          aria-hidden
          style={{ left: tipLeft }}
          className={cn(
            'absolute size-3.5 -translate-x-1/2 rotate-45 bg-card',
            below ? '-top-1.5 rounded-tl-[3px]' : '-bottom-1.5 rounded-br-[3px]',
          )}
        />
        <p className={cn(PRINTED_LABEL, 'relative mb-1.5 flex items-center gap-1.5 tabular-nums')}>
          <MapPin aria-hidden className="size-3" />
          <span>
            {latitude} · {longitude}
          </span>
        </p>
        <div className="relative">{body}</div>
      </div>
    </>
  )
}

/** A secondary button on paper: outlined in the action's black. */
const OUTLINE_BUTTON = 'min-h-11 flex-1 border-primary bg-transparent text-card-foreground hover:bg-card-foreground/8'

/** The "Position" step's card, at the bottom of the map: drag the pin if needed, then confirm. */
export function PlacePositionCard({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const { t } = useTranslation()
  return (
    <div
      data-covers-map
      className={cn(
        PAPER_CARD,
        'absolute inset-x-2.5 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-20',
        'sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:w-[440px] sm:-translate-x-1/2',
      )}
    >
      <p className="font-semibold">{t('placeDraft.position.hint')}</p>
      <div className="mt-3 flex gap-2">
        <Button variant="outline" className={OUTLINE_BUTTON} onClick={onCancel}>
          {t('placeDraft.cancel')}
        </Button>
        <Button className="min-h-11 flex-[1.6]" onClick={onConfirm}>
          {t('placeDraft.position.confirm')}
          <ArrowRight aria-hidden className="text-ink" />
        </Button>
      </div>
    </div>
  )
}

/** A short message once a place is added, at the top of the map. */
export function PlaceAddedMessage({ name }: { name: string }) {
  const { t } = useTranslation()
  return (
    <p
      role="status"
      className={cn(
        PAPER_CARD,
        'absolute top-[calc(0.75rem+env(safe-area-inset-top,0px))] left-1/2 z-20 flex max-w-[calc(100%-1.25rem)] -translate-x-1/2 items-center gap-2 px-4 py-2.5 text-sm font-semibold',
      )}
    >
      <Check aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{t('placeDraft.added', { name })}</span>
    </p>
  )
}
