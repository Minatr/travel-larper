/** What a text in the search bar holds: a Google Maps link, a link to another site, or no link (words to search). */
export type PastedLink = 'googleMaps' | 'other' | null

// The link in a pasted text: Android shares "Musée du Louvre https://maps.app.goo.gl/…".
const LINK_PATTERN = /https?:\/\/\S+/i

// A domain of Google: google.com, google.fr, google.co.uk, google.com.au…
const GOOGLE_DOMAIN = /^google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/

/**
 * Tells the link in `text`, as the backend reads it: a short link of the "Share" button (maps.app.goo.gl), a long one
 * of google.<domain>/maps or maps.google.<domain>. Another site is told at once, without asking the backend.
 */
export function pastedLink(text: string): PastedLink {
  const found = LINK_PATTERN.exec(text)?.[0]
  if (found === undefined) {
    return null
  }
  let link: URL
  try {
    link = new URL(found)
  } catch {
    return 'other'
  }
  return isGoogleMapsLink(link) ? 'googleMaps' : 'other'
}

function isGoogleMapsLink(link: URL): boolean {
  const host = link.hostname.toLowerCase()
  if (host === 'maps.app.goo.gl') {
    return link.pathname.length > 1
  }
  if (host === 'goo.gl') {
    return link.pathname.startsWith('/maps/')
  }
  const bare = host.replace(/^www\./, '')
  if (bare.startsWith('maps.')) {
    return GOOGLE_DOMAIN.test(bare.slice('maps.'.length))
  }
  return GOOGLE_DOMAIN.test(bare) && (link.pathname === '/maps' || link.pathname.startsWith('/maps/'))
}
