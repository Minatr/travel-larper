import { useEffect, useState } from 'react'

/** How long a flash message stays, in milliseconds. */
const FLASH_MESSAGE_MS = 3000

/** A short message over the map ("Louvre added"), gone after 3 seconds; a new one replaces it. */
export function useFlashMessage(): [message: string | null, show: (message: string) => void] {
  // With its time: the same message twice in a row still restarts the countdown.
  const [flash, setFlash] = useState<{ message: string; at: number } | null>(null)

  useEffect(() => {
    if (flash === null) {
      return
    }
    const timer = window.setTimeout(() => setFlash(null), FLASH_MESSAGE_MS)
    return () => window.clearTimeout(timer)
  }, [flash])

  return [flash?.message ?? null, (message) => setFlash({ message, at: performance.now() })]
}
