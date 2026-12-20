import { ExternalLink, MapPinned } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { OUTLINE_BUTTON, PRINTED_LABEL } from '../lib/paperStyles.ts'
import { websiteLabel } from '../lib/placeDetails.ts'
import type { DraftFields } from '../lib/placeDraft.ts'
import { cn } from '../lib/utils.ts'
import { Button } from './ui/button.tsx'

/**
 * What OpenStreetMap knows of a place about to be added and its form lacks (`offer`), listed above the details, never
 * filled in by itself: "Use all" fills the empty fields, "Dismiss" hides it. The website opens, to check it first.
 */
export function OsmInfoOffer({
  offer,
  onUse,
  onDismiss,
}: {
  offer: Partial<DraftFields>
  onUse: () => void
  onDismiss: () => void
}) {
  const { t } = useTranslation()
  const methods = offer.paymentMethods?.map((method) => t(`placeDraft.details.paymentMethod.${method}`)).join(', ')
  return (
    <section
      aria-label={t('placeDraft.osmOffer.title')}
      className="mt-3 rounded-lg bg-card-foreground/6 p-3 text-[0.8125rem]"
    >
      <p className={cn(PRINTED_LABEL, 'flex items-center gap-1.5')}>
        <MapPinned aria-hidden className="size-3.5" />
        {t('placeDraft.osmOffer.title')}
      </p>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {offer.website !== undefined && (
          <OfferLine label={t('placeDraft.details.website')}>
            <a
              href={offer.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-1 font-semibold underline underline-offset-2"
            >
              <span className="truncate">{websiteLabel(offer.website)}</span>
              <ExternalLink aria-hidden className="size-3 shrink-0" />
            </a>
          </OfferLine>
        )}
        {offer.phone !== undefined && (
          <OfferLine label={t('placeDraft.details.phone')}>
            <span className="font-semibold tabular-nums">{offer.phone}</span>
          </OfferLine>
        )}
        {offer.price !== undefined && (
          <OfferLine label={t('placeDraft.details.pricePerPerson')}>
            <span className="font-semibold">{t('placeDraft.osmOffer.free')}</span>
          </OfferLine>
        )}
        {methods !== undefined && (
          <OfferLine label={t('placeDraft.details.payment')}>
            <span className="font-semibold">{methods}</span>
          </OfferLine>
        )}
      </dl>
      <div className="mt-2.5 flex gap-2">
        <Button type="button" onClick={onUse} className="min-h-9 flex-1">
          {t('placeDraft.osmOffer.useAll')}
        </Button>
        <Button type="button" variant="outline" onClick={onDismiss} className={cn(OUTLINE_BUTTON, 'min-h-9')}>
          {t('placeDraft.osmOffer.dismiss')}
        </Button>
      </div>
    </section>
  )
}

function OfferLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-card-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}
