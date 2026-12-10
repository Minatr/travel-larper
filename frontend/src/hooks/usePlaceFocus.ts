import { useEffect, useRef } from 'react'

import type { MapLibreMap } from '../lib/maplibre.ts'
import type { Position } from '../lib/placeDraft.ts'
import { PLACE_ZOOM } from '../lib/placePins.ts'
import { freeAreaOffset } from './useDraftCamera.ts'

/** A place to show on the map, chosen in the search bar: `key` tells a new choice from the same place chosen again. */
export type PlaceFocus = { position: Position; area: string | null; key: number }

/**
 * Glides `map` to the place of `focus`, close enough to see its streets, in the part of the map left free by the
 * panel. A place in another part of the country (`area`: a distant territory, or null for the mainland) waits for the
 * map to have moved there, as the map cannot leave the part it frames.
 */
export function usePlaceFocus(map: MapLibreMap | null, focus: PlaceFocus | null, area: string | null) {
  const doneRef = useRef<number | null>(null)

  useEffect(() => {
    if (map === null || focus === null || focus.area !== area || doneRef.current === focus.key) {
      return
    }
    doneRef.current = focus.key
    const go = () =>
      map.easeTo({
        center: [focus.position.longitude, focus.position.latitude],
        zoom: Math.max(map.getZoom(), PLACE_ZOOM),
        offset: freeAreaOffset(map.getContainer()),
      })
    // Still gliding to the territory: its limits are set on arrival, and would stop the map on its way to the place.
    if (map.isMoving()) {
      map.once('moveend', go)
    } else {
      go()
    }
  }, [map, focus, area])
}
