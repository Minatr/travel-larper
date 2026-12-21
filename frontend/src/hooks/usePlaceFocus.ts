import { useEffect, useRef } from 'react'

import { GLIDE_CURVE, GLIDE_SPEED } from '../lib/countryTransition.ts'
import type { MapLibreMap } from '../lib/maplibre.ts'
import type { Position } from '../lib/placeDraft.ts'
import { PLACE_ZOOM } from '../lib/placePins.ts'
import { placeOffset } from './useDraftCamera.ts'

/**
 * A place to show on the map, chosen in the search bar: `key` tells a new choice from the same place chosen again.
 * `fly`: in a country just opened for it (TL-89), the map flies there in one move. `zoom`: another than PLACE_ZOOM.
 */
export type PlaceFocus = { position: Position; area: string | null; key: number; fly?: boolean; zoom?: number }

/**
 * Glides `map` to the place of `focus`, among its streets (PLACE_ZOOM, from further out or closer in), in the middle
 * of the screen (placeOffset). A place in another part of the country (`area`: a distant territory, or null for the
 * mainland) waits for the map to have moved there, as the map cannot leave the part it frames. In a country just
 * opened for it, the map flies straight to the place rather than to the country first, then to the place.
 */
export function usePlaceFocus(map: MapLibreMap | null, focus: PlaceFocus | null, area: string | null) {
  const doneRef = useRef<number | null>(null)

  useEffect(() => {
    if (map === null || focus === null || focus.area !== area || doneRef.current === focus.key) {
      return
    }
    doneRef.current = focus.key
    const center: [number, number] = [focus.position.longitude, focus.position.latitude]
    if (focus.fly === true) {
      // Ends the glide to the country's frame, which sets its limits, then one flight to the place.
      map.stop()
      map.flyTo({
        center,
        zoom: focus.zoom ?? PLACE_ZOOM,
        offset: placeOffset(map.getContainer()),
        speed: GLIDE_SPEED,
        curve: GLIDE_CURVE,
      })
      return
    }
    const go = () =>
      map.easeTo({
        center,
        // Always the same: the place among its streets, even from closer in.
        zoom: focus.zoom ?? PLACE_ZOOM,
        offset: placeOffset(map.getContainer()),
      })
    // Still gliding to the territory: its limits are set on arrival, and would stop the map on its way to the place.
    if (map.isMoving()) {
      map.once('moveend', go)
    } else {
      go()
    }
  }, [map, focus, area])
}
