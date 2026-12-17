/** Cents in a unit of any currency: prices are integer cents, ×100 whatever the currency (1,500 ¥ is 150000). */
const CENTS_PER_UNIT = 100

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
