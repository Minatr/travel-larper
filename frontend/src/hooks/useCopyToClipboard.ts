import { useEffect, useState } from 'react'

/** How long `copied` stays true after a copy. */
const COPIED_MS = 1500

/**
 * Copies a text to the clipboard: `copied` is true for 1.5 s after it worked, for the button to say so. A refused copy
 * (an old browser, a page without the permission) leaves the text there to select by hand.
 */
export function useCopyToClipboard(): { copy: (text: string) => void; copied: boolean } {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])
  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      (error: unknown) => console.warn('copy refused', error),
    )
  }
  return { copy, copied }
}
