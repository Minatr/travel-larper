import { useEffect, useState } from 'react'

import type { OsmInfo } from '../models/place.ts'
import { fetchOsmInfo, type OsmTarget } from '../services/places.ts'

/**
 * What OpenStreetMap tells of a place about to be added (`target`), to offer in its form: null while asked, when the
 * API cannot tell, or without a target. Asked again only when the target changes.
 */
export function useOsmInfo(target: OsmTarget | null): OsmInfo | null {
  const key = target === null ? null : JSON.stringify(target)
  // Tied to what it was asked for: another target shows nothing until its own answer.
  const [found, setFound] = useState<{ key: string; info: OsmInfo | null } | null>(null)

  useEffect(() => {
    if (key === null) {
      return
    }
    const controller = new AbortController()
    fetchOsmInfo(JSON.parse(key) as OsmTarget, controller.signal)
      .then((info) => setFound({ key, info }))
      .catch(() => {
        // Aborted: another target, or the form closed.
      })
    return () => controller.abort()
  }, [key])

  return found !== null && found.key === key ? found.info : null
}
