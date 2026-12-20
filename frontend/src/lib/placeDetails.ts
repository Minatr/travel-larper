/** Cents in a unit of any currency: prices are integer cents, ×100 whatever the currency (1,500 ¥ is 150000). */
/** Cents in a unit of a currency, as the API counts them whatever the currency. */
export const CENTS_PER_UNIT = 100

/**
 * "25 €", "12,50 €", "1 500 ¥": an estimated price in the user's language, cents shown only when there are some. The
 * division is for display only: amounts stay integer cents everywhere else.
 */
export function formatPrice(cents: number, currency: string, locale: string): string {
  const amount = cents / CENTS_PER_UNIT
  const whole = cents % CENTS_PER_UNIT === 0
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(amount)
  } catch {
    // A currency the browser does not know.
    return `${amount} ${currency}`
  }
}

/** Whether a link may be opened from a sheet: http or https only, never a javascript: link (checked by the API too). */
export function isWebLink(link: string): boolean {
  try {
    const { protocol } = new URL(link)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

/** "louvre.fr" for https://www.louvre.fr/visit?lang=fr: the site's name, short enough for a line. */
export function websiteLabel(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return link
  }
}

/** Longest website of a place, in characters: the API's limit. */
export const PLACE_WEBSITE_MAX_LENGTH = 2000
/** Longest notes of a place, in characters: the API's limit. */
export const PLACE_NOTES_MAX_LENGTH = 5000

/** Highest price of a place, in cents: the API's limit, a billion in any currency (the dong, the rial). */
export const PLACE_PRICE_MAX_CENTS = 100_000_000_000

/**
 * An amount as typed: whole units, then at most two decimals, after a point or a comma. Read beyond the limit, so
 * that a price too high is told apart from a text that is no amount.
 */
const TYPED_AMOUNT = /^(\d{1,12})(?:[.,](\d{1,2}))?$/

/**
 * The cents of a price as typed ("12", "12,5", "1 500"), worked out on the text, never through a float; null when it
 * is not one. Empty is no price at all: undefined.
 */
export function parsePrice(text: string): number | null | undefined {
  const compact = text.replace(/\s/g, '')
  if (compact === '') {
    return undefined
  }
  const match = TYPED_AMOUNT.exec(compact)
  if (match === null) {
    return null
  }
  const [, units, decimals = ''] = match
  return Number(units) * CENTS_PER_UNIT + Number(decimals.padEnd(2, '0'))
}

/** A price in cents, to type over: "22" or "12.50", without the currency. */
export function priceText(cents: number): string {
  const units = Math.floor(cents / CENTS_PER_UNIT)
  const rest = cents % CENTS_PER_UNIT
  return rest === 0 ? String(units) : `${units}.${String(rest).padStart(2, '0')}`
}

/** A website as typed, ready to save: trimmed, "https://" put before a bare site ("louvre.fr"); empty stays empty. */
export function normalizedWebsite(text: string): string {
  const trimmed = text.trim()
  if (trimmed === '' || /^[a-z][a-z\d+.-]*:/i.test(trimmed)) {
    return trimmed
  }
  return `https://${trimmed}`
}

/** Longest phone number of a place, in characters: the API's limit. */
export const PLACE_PHONE_MAX_LENGTH = 30

// Digits, spaces and the usual signs, as the API checks them.
const PHONE_PATTERN = /^\+?[0-9 ().\-/]+$/
// The fewest digits of a phone number: the shortest emergency numbers (112) have three.
const MIN_PHONE_DIGITS = 3

/** Whether a trimmed text is a phone number the API keeps. */
export function isPhone(text: string): boolean {
  return (
    text.length <= PLACE_PHONE_MAX_LENGTH &&
    PHONE_PATTERN.test(text) &&
    text.replace(/[^0-9]/g, '').length >= MIN_PHONE_DIGITS
  )
}

/** The tel: link of a phone number, without its spaces and signs: "+33140204848" calls on any phone. */
export function phoneLink(phone: string): string {
  return `tel:${phone.replace(/[^0-9+]/g, '')}`
}
