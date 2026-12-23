/**
 * The printed details of the account passport (AccountPassport) and of the profile (PassportIdentity).
 */

/** Number of characters of a line, as on the passport page under the photo: decoration, cut by the panel's width. */
const LINE_LENGTH = 44

/** The "issuing country" of the app's passports, after the `P<` that opens a real one. */
const ISSUER = 'TLR'

/**
 * The machine-readable line printed at the bottom of a passport, made from the user's name: `P<TLRMARTIN<B<<<<…`.
 * Only capital letters without accents, as on a real one; any other character becomes a `<` filler.
 */
export function passportLine(displayName: string): string {
  const letters = displayName
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z]+/g, '<')
  return `P<${ISSUER}${letters}`.padEnd(LINE_LENGTH, '<').slice(0, LINE_LENGTH)
}

/**
 * The first character of the name, standing for the user until the profile photo. Spread, not charAt: an emoji spans
 * two UTF-16 units.
 */
export function initialOf(displayName: string): string {
  return ([...displayName][0] ?? '').toUpperCase()
}

/**
 * "Nov 2026": the month the account was approved, in `locale`, for "travelling since". In the local time zone, as any
 * date shown.
 */
export function monthYear(isoDate: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(new Date(isoDate))
}

/** "TL 6F1C 2A9E": the passport number, the start of the account's id, printed in groups like a real one. */
export function passportNumber(id: string): string {
  const digits = id.replace(/-/g, '').slice(0, 8).toUpperCase()
  return `TL ${digits.slice(0, 4)} ${digits.slice(4)}`
}

/** The name of `language` in that language ("français", "English"), as printed on the passport. */
export function languageName(language: string): string {
  return new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language
}

/**
 * The name as the signature's barcode prints it: Code 39 knows only capitals, digits and spaces, and its asterisks
 * mark the start and the stop.
 */
export function signatureCode(displayName: string): string {
  const printable = displayName
    .normalize('NFD')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .toUpperCase()
    .trim()
  return `*${printable}*`
}
