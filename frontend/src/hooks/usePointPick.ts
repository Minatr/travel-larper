import type { MapMouseEvent } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

import type { MapLibreMap } from '../lib/maplibre.ts'
import type { Position } from '../lib/placeDraft.ts'

/**
 * While `picking`, a crosshair on `map` and the next click handed to `onPick`: the point the nearest places are
 * counted from.
 */
export function usePointPick(map: MapLibreMap | null, picking: boolean, onPick: (position: Position) => void) {
  const onPickRef = useRef(onPick)
  useEffect(() => {
    onPickRef.current = onPick
  })

  useEffect(() => {
    if (map === null || !picking) {
      return
    }
    const onClick = (event: MapMouseEvent) => {
      // Wrapped: past the antimeridian, MapLibre counts on beyond 180°.
      const { lng, lat } = event.lngLat.wrap()
      onPickRef.current({ longitude: lng, latitude: lat })
    }
    map.getCanvas().style.cursor = 'crosshair'
    map.on('click', onClick)
    return () => {
      map.getCanvas().style.cursor = ''
      map.off('click', onClick)
    }
  }, [map, picking])
}
