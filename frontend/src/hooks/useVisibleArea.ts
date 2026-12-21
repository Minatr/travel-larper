import { useEffect, useRef } from 'react'

import type { Bounds } from '../lib/geo.ts'
import type { MapLibreMap } from '../lib/maplibre.ts'
import { panelReachPx } from '../lib/paperStyles.ts'

/**
 * While `onArea` is given, hands it the part of `map` in sight once set up, then after each move and resize: west,
 * south, east, north, right of the country's panel (on a computer, where it is used). After a move, not during it:
 * a list following every frame would flicker.
 */
export function useVisibleArea(map: MapLibreMap | null, onArea: ((area: Bounds) => void) | undefined) {
  const onAreaRef = useRef(onArea)
  useEffect(() => {
    onAreaRef.current = onArea
  })
  const wanted = onArea !== undefined

  useEffect(() => {
    if (map === null || !wanted) {
      return
    }
    const report = () => {
      const { clientWidth, clientHeight } = map.getContainer()
      // A window narrower than the panel: what is left of the map.
      const left = Math.min(panelReachPx(clientWidth), clientWidth - 1)
      const northWest = map.unproject([left, 0])
      const southEast = map.unproject([clientWidth, clientHeight])
      onAreaRef.current?.([northWest.lng, southEast.lat, southEast.lng, northWest.lat])
    }
    report()
    map.on('moveend', report)
    map.on('resize', report)
    return () => {
      map.off('moveend', report)
      map.off('resize', report)
    }
  }, [map, wanted])
}
