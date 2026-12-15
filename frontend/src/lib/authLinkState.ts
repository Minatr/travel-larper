/**
 * What a link to a tag (login, sign-up, account) carries in its state, unseen in the URL: how the tag comes in, and
 * the country page it opens over. A history state can hold anything (another tab of the site, an old version of the
 * app), so it is only ever read through readAuthLinkState, which keeps what it can check.
 */
import { matchPath } from 'react-router'

import { hasMap } from './countryCode.ts'
import { findInset } from './territories.ts'

/** A country page: the country (ISO code, upper case) and the distant territory shown, if any. */
export type CountryPlace = { code: string; territory: string | null }

/** State of a link to a tag. */
export type AuthLinkState = {
  /** Opened by a click on a button (the account button, a sign-in invite): the tag is printed as it comes in. */
  print?: true
  /** Reached from another tag: it turns round. */
  turn?: true
  /** The country page the tag opens over: it stays behind, instead of the globe. */
  over?: CountryPlace
}

/** The pages shown as a tag, over the globe or over a country page. */
export const TAG_PATHS = ['/login', '/register', '/account']

const COUNTRY_PATH = '/countries/:code'
const TERRITORY_PARAM = 'territory'

/** Whether `pathname` is one of the tags. */
export function isTagPath(pathname: string): boolean {
  return TAG_PATHS.some((path) => matchPath(path, pathname) !== null)
}

/**
 * The country page at this URL, or null. The code is not checked: an unknown one still opens its page, which says it
 * does not exist.
 */
export function countryPlaceOf(pathname: string, search: string): CountryPlace | null {
  const match = matchPath(COUNTRY_PATH, pathname)
  if (match === null) {
    return null
  }
  return { code: (match.params.code ?? '').toUpperCase(), territory: new URLSearchParams(search).get(TERRITORY_PARAM) }
}

/** The URL of a country page, built from its parts: never a raw string read from somewhere. */
export function countryPath({ code, territory }: CountryPlace): string {
  const path = `/countries/${encodeURIComponent(code)}`
  return territory === null ? path : `${path}?${new URLSearchParams({ [TERRITORY_PARAM]: territory }).toString()}`
}

/** The state of a link to a tag: `state`, plus the country page it opens over when there is one. */
export function linkStateOver(place: CountryPlace | null, state: Omit<AuthLinkState, 'over'> = {}): AuthLinkState {
  return place === null ? state : { ...state, over: place }
}

/** What can be trusted in a location's state: the known flags, and a country page only if its map can open. */
export function readAuthLinkState(state: unknown): AuthLinkState {
  if (typeof state !== 'object' || state === null) {
    return {}
  }
  const { print, turn, over } = state as Record<string, unknown>
  const read: AuthLinkState = {}
  if (print === true) {
    read.print = true
  }
  if (turn === true) {
    read.turn = true
  }
  const place = readCountryPlace(over)
  if (place !== null) {
    read.over = place
  }
  return read
}

// A country whose map can open, and one of its distant territories, or none when it is unknown.
function readCountryPlace(value: unknown): CountryPlace | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const { code, territory } = value as Record<string, unknown>
  if (typeof code !== 'string' || !hasMap(code)) {
    return null
  }
  const inset = typeof territory === 'string' ? findInset(code, territory) : null
  return { code, territory: inset?.id ?? null }
}
