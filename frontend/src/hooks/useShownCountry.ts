import { useLocation } from 'react-router'

import { type CountryPlace, countryPlaceOf, isTagPath, readAuthLinkState } from '../lib/authLinkState.ts'

/**
 * The country page on screen: the one of the URL, or the one a tag (login, sign-up, account) opened over, kept in the
 * link's state. Null over the globe, and on any other page.
 */
export function useShownCountry(): CountryPlace | null {
  const { pathname, search, state } = useLocation()
  const fromUrl = countryPlaceOf(pathname, search)
  if (fromUrl !== null) {
    return fromUrl
  }
  return isTagPath(pathname) ? (readAuthLinkState(state).over ?? null) : null
}
