import { Banknote, Check, ChevronDown, Clock, CreditCard, type LucideIcon, X } from 'lucide-react'
import { Select } from 'radix-ui'
import { type ReactNode, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useCountryInfo } from '../hooks/useCountryInfo.ts'
import { currencyLabel } from '../lib/countryFacts.ts'
import { PRINTED_LABEL } from '../lib/paperStyles.ts'
import {
  CENTS_PER_UNIT,
  PLACE_NOTES_MAX_LENGTH,
  PLACE_PHONE_MAX_LENGTH,
  PLACE_PRICE_MAX_CENTS,
  PLACE_WEBSITE_MAX_LENGTH,
} from '../lib/placeDetails.ts'
import { type DraftFields, type InvalidDetail, osmOffer } from '../lib/placeDraft.ts'
import { cn } from '../lib/utils.ts'
import type { OsmInfo, PaymentMethod } from '../models/place.ts'
import { OsmInfoOffer } from './OsmInfoOffer.tsx'

/** A text field on paper, as the name's. */
export const FIELD =
  'block min-h-10 w-full rounded-lg bg-field px-3 text-base text-card-foreground pointer-fine:text-sm shadow-[inset_0_0_0_1.5px_rgb(23_25_30/0.18)] placeholder:text-card-muted-foreground focus-visible:shadow-[inset_0_0_0_2px_var(--primary)] focus-visible:outline-none'

/** The means of payment a form offers, with their icons, in the order they are kept. */
const PAYMENT_METHODS: { method: PaymentMethod; icon: LucideIcon }[] = [
  { method: 'card', icon: CreditCard },
  { method: 'cash', icon: Banknote },
]

// A means of payment to tick: turquoise once ticked (the selection's color), like the categories.
const PAYMENT_CHOICE =
  'flex min-h-10 items-center gap-1.5 rounded-full border border-card-foreground/20 px-3.5 text-sm font-semibold aria-pressed:border-selection aria-pressed:bg-selection aria-pressed:text-selection-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

/** The currency codes the browser can name, for the currencies beyond the country's. */
function allCurrencies(): string[] {
  try {
    return Intl.supportedValuesOf('currency')
  } catch {
    return []
  }
}

/**
 * The details of a place in its form, shown like the rest but marked optional: the estimated price and its currency
 * (the country's by default), the means of payment, the website, the phone, the notes. `invalid` points at the one
 * that cannot be saved as typed. What OpenStreetMap knows and the form lacks is offered above them, to use in one tap.
 */
export function PlaceDetailsFields({
  fields,
  onEdit,
  country,
  invalid,
  newPlace,
  osmInfo,
}: {
  fields: DraftFields
  onEdit: (fields: Partial<DraftFields>) => void
  /** The country of the map, upper case: its currency is the price's by default. */
  country: string
  invalid: InvalidDetail | null
  /** A place being added: its hours are looked up once it is. */
  newPlace: boolean
  /** What OpenStreetMap tells of the place, null when nothing (yet). */
  osmInfo: OsmInfo | null
}) {
  const { t } = useTranslation()
  const [dismissed, setDismissed] = useState(false)
  const offer = osmInfo === null || dismissed ? {} : osmOffer(osmInfo, fields)
  return (
    <>
      {Object.keys(offer).length > 0 && (
        <OsmInfoOffer offer={offer} onUse={() => onEdit(offer)} onDismiss={() => setDismissed(true)} />
      )}
      <PriceField
        fields={fields}
        onEdit={onEdit}
        country={country}
        invalid={invalid === 'price' || invalid === 'priceTooHigh' ? invalid : null}
      />
      <PaymentField fields={fields} onEdit={onEdit} />
      <WebsiteField fields={fields} onEdit={onEdit} invalid={invalid === 'website'} />
      <PhoneField fields={fields} onEdit={onEdit} invalid={invalid === 'phone'} />
      <NotesField fields={fields} onEdit={onEdit} />
      {newPlace && (
        <p className="mt-2 flex items-center gap-1.5 text-[0.75rem] text-card-muted-foreground">
          <Clock aria-hidden className="size-3.5 shrink-0" />
          {t('placeDraft.details.hoursLater')}
        </p>
      )}
    </>
  )
}

/** A field's label, marked optional: the place saves without it. */
function OptionalLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <label htmlFor={htmlFor} className={PRINTED_LABEL}>
      {children}
      <span className="tracking-normal text-card-muted-foreground normal-case"> · {t('placeDraft.form.optional')}</span>
    </label>
  )
}

// The price and its currency: none chosen yet, the country's is, once its fact sheet is in (shown, so saved).
function PriceField({
  fields,
  onEdit,
  country,
  invalid,
}: {
  fields: DraftFields
  onEdit: (fields: Partial<DraftFields>) => void
  country: string
  invalid: 'price' | 'priceTooHigh' | null
}) {
  const { t, i18n } = useTranslation()
  const priceId = useId()
  const errorId = useId()
  const info = useCountryInfo(country)
  const countryCurrencies = info.kind === 'loaded' ? info.info.currencies : []
  const defaultCurrency = countryCurrencies[0]
  useEffect(() => {
    if (fields.currency === '' && defaultCurrency !== undefined) {
      onEdit({ currency: defaultCurrency })
    }
  }, [fields.currency, defaultCurrency, onEdit])
  return (
    <div className="mt-3">
      <OptionalLabel htmlFor={priceId}>{t('placeDraft.details.pricePerPerson')}</OptionalLabel>
      <div className="mt-1 flex gap-2">
        <input
          id={priceId}
          value={fields.price}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={invalid !== null}
          aria-describedby={invalid !== null ? errorId : undefined}
          onChange={(event) => onEdit({ price: event.target.value })}
          className={cn(FIELD, 'min-w-0 flex-1', invalid !== null && 'shadow-[inset_0_0_0_2px_var(--destructive)]')}
        />
        <CurrencySelect
          chosen={fields.currency}
          countryCurrencies={countryCurrencies}
          onChoose={(currency) => onEdit({ currency })}
        />
      </div>
      {invalid !== null && (
        <p id={errorId} className="mt-1 text-[0.8125rem] text-destructive">
          {invalid === 'price'
            ? t('placeDraft.details.priceInvalid')
            : t('placeDraft.details.priceTooHigh', {
                max: new Intl.NumberFormat(i18n.language).format(PLACE_PRICE_MAX_CENTS / CENTS_PER_UNIT),
              })}
        </p>
      )}
    </div>
  )
}

// A currency line: 44 px tall, turquoise under the pointer or the keyboard, like the account menu's.
const CURRENCY_ITEM =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-md py-1.5 pr-8 pl-2.5 outline-none select-none relative data-highlighted:bg-selection data-highlighted:text-selection-foreground'

/**
 * The currency of the price, in a paper list rather than the browser's: the country's first, then every other the
 * browser can name. Typing a code's first letters jumps to it.
 */
function CurrencySelect({
  chosen,
  countryCurrencies,
  onChoose,
}: {
  chosen: string
  countryCurrencies: string[]
  onChoose: (currency: string) => void
}) {
  const { t } = useTranslation()
  const others = allCurrencies().filter((code) => !countryCurrencies.includes(code))
  // A currency saved earlier that the browser cannot name stays choosable.
  const kept = chosen !== '' && !countryCurrencies.includes(chosen) && !others.includes(chosen) ? [chosen] : []
  return (
    <Select.Root value={chosen === '' ? undefined : chosen} onValueChange={onChoose}>
      <Select.Trigger
        aria-label={t('placeDraft.details.currency')}
        className={cn(FIELD, 'flex w-auto shrink-0 items-center gap-1.5 pr-2.5 font-semibold')}
      >
        <Select.Value placeholder={t('placeDraft.details.currency')} />
        <Select.Icon>
          <ChevronDown aria-hidden className="size-4 text-card-muted-foreground" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        {/* Paper over paper: a lighter sheet, an ink-dark edge and a deep shadow set it apart from the form. */}
        <Select.Content
          position="popper"
          align="end"
          sideOffset={6}
          className="z-50 max-h-[min(18rem,var(--radix-select-content-available-height))] w-64 overflow-hidden rounded-[10px] bg-field text-sm text-card-foreground shadow-[0_0_0_1.5px_rgb(23_25_30/0.35),0_14px_32px_rgb(0_0_0/0.45),0_3px_8px_rgb(0_0_0/0.25)]"
        >
          <Select.Viewport className="scrollbar-paper p-1.5">
            {countryCurrencies.length > 0 && (
              <>
                <Select.Group>
                  <Select.Label className={cn(PRINTED_LABEL, 'px-2.5 pt-1.5 pb-1')}>
                    {t('placeDraft.details.countryCurrencies')}
                  </Select.Label>
                  {countryCurrencies.map((code) => (
                    <CurrencyItem key={code} code={code} />
                  ))}
                </Select.Group>
                <Select.Separator className="mx-2.5 my-1.5 border-t border-dashed border-card-foreground/20" />
              </>
            )}
            <Select.Group>
              {[...kept, ...others].map((code) => (
                <CurrencyItem key={code} code={code} />
              ))}
            </Select.Group>
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}

// The code in bold, then its name; the trigger shows the code alone.
function CurrencyItem({ code }: { code: string }) {
  const { i18n } = useTranslation()
  const name = currencyLabel(code, i18n.language)
  return (
    <Select.Item value={code} textValue={`${code} ${name}`} className={CURRENCY_ITEM}>
      <Select.ItemText>
        <span className="font-semibold">{code}</span>
      </Select.ItemText>
      <span className="min-w-0 truncate text-[0.8125rem] opacity-75">{name}</span>
      <Select.ItemIndicator className="absolute right-2.5">
        <Check aria-hidden className="size-4" />
      </Select.ItemIndicator>
    </Select.Item>
  )
}

// The means of payment, ticked or not: none ticked is "not known", not "none accepted".
function PaymentField({ fields, onEdit }: { fields: DraftFields; onEdit: (fields: Partial<DraftFields>) => void }) {
  const { t } = useTranslation()
  const labelId = useId()
  const toggle = (method: PaymentMethod) =>
    onEdit({
      paymentMethods: fields.paymentMethods.includes(method)
        ? fields.paymentMethods.filter((other) => other !== method)
        : PAYMENT_METHODS.map((choice) => choice.method).filter(
            (other) => other === method || fields.paymentMethods.includes(other),
          ),
    })
  return (
    <div role="group" aria-labelledby={labelId} className="mt-3">
      <p id={labelId} className={PRINTED_LABEL}>
        {t('placeDraft.details.payment')}
        <span className="tracking-normal text-card-muted-foreground normal-case">
          {' '}
          · {t('placeDraft.form.optional')}
        </span>
      </p>
      <div className="mt-1 flex flex-wrap gap-2">
        {PAYMENT_METHODS.map(({ method, icon: Icon }) => (
          <button
            key={method}
            type="button"
            aria-pressed={fields.paymentMethods.includes(method)}
            onClick={() => toggle(method)}
            className={PAYMENT_CHOICE}
          >
            <Icon aria-hidden className="size-4" />
            {t(`placeDraft.details.paymentMethod.${method}`)}
          </button>
        ))}
      </div>
    </div>
  )
}

function PhoneField({
  fields,
  onEdit,
  invalid,
}: {
  fields: DraftFields
  onEdit: (fields: Partial<DraftFields>) => void
  invalid: boolean
}) {
  const { t } = useTranslation()
  const phoneId = useId()
  const errorId = useId()
  return (
    <div className="mt-3">
      <OptionalLabel htmlFor={phoneId}>{t('placeDraft.details.phone')}</OptionalLabel>
      <div className="relative mt-1">
        <input
          id={phoneId}
          type="tel"
          inputMode="tel"
          value={fields.phone}
          maxLength={PLACE_PHONE_MAX_LENGTH}
          autoComplete="off"
          placeholder={t('placeDraft.details.phonePlaceholder')}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(event) => onEdit({ phone: event.target.value })}
          className={cn(FIELD, 'pr-11', invalid && 'shadow-[inset_0_0_0_2px_var(--destructive)]')}
        />
        {fields.phone !== '' && (
          <ClearButton label={t('placeDraft.details.clearPhone')} onClear={() => onEdit({ phone: '' })} />
        )}
      </div>
      {invalid && (
        <p id={errorId} className="mt-1 text-[0.8125rem] text-destructive">
          {t('placeDraft.details.phoneInvalid')}
        </p>
      )}
    </div>
  )
}

function WebsiteField({
  fields,
  onEdit,
  invalid,
}: {
  fields: DraftFields
  onEdit: (fields: Partial<DraftFields>) => void
  invalid: boolean
}) {
  const { t } = useTranslation()
  const websiteId = useId()
  const errorId = useId()
  return (
    <div className="mt-3">
      <OptionalLabel htmlFor={websiteId}>{t('placeDraft.details.website')}</OptionalLabel>
      <div className="relative mt-1">
        <input
          id={websiteId}
          type="url"
          inputMode="url"
          value={fields.website}
          maxLength={PLACE_WEBSITE_MAX_LENGTH}
          autoComplete="off"
          placeholder={t('placeDraft.details.websitePlaceholder')}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(event) => onEdit({ website: event.target.value })}
          className={cn(FIELD, 'pr-11', invalid && 'shadow-[inset_0_0_0_2px_var(--destructive)]')}
        />
        {fields.website !== '' && (
          <ClearButton label={t('placeDraft.details.clearWebsite')} onClear={() => onEdit({ website: '' })} />
        )}
      </div>
      {invalid && (
        <p id={errorId} className="mt-1 text-[0.8125rem] text-destructive">
          {t('placeDraft.details.websiteInvalid')}
        </p>
      )}
    </div>
  )
}

function NotesField({ fields, onEdit }: { fields: DraftFields; onEdit: (fields: Partial<DraftFields>) => void }) {
  const { t } = useTranslation()
  const notesId = useId()
  return (
    <div className="mt-3">
      <OptionalLabel htmlFor={notesId}>{t('placeDraft.details.notes')}</OptionalLabel>
      <textarea
        id={notesId}
        value={fields.notes}
        rows={3}
        maxLength={PLACE_NOTES_MAX_LENGTH}
        placeholder={t('placeDraft.details.notesPlaceholder')}
        onChange={(event) => onEdit({ notes: event.target.value })}
        className={cn(FIELD, 'mt-1 resize-y py-2 leading-snug')}
      />
    </div>
  )
}

// Empties a field in one tap, inside it on the right: a long link or number is tedious to erase on a phone.
function ClearButton({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClear}
      className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-card-muted-foreground hover:text-card-foreground"
    >
      <X aria-hidden className="size-4" />
    </button>
  )
}
