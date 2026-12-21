import { useEffect, useRef, useState } from 'react'

import { type MapLibreMap, MapLibreMarker } from '../lib/maplibre.ts'
import type { Position } from '../lib/placeDraft.ts'

/**
 * The pin of a place being added, or the point the nearest places are counted from, on `map` at `position` (none when
 * null), dragged while `draggable`; `onMove` gets where it is dropped. Unlike the other pins, an HTML element:
 * MapLibre lets a marker be dragged, with a mouse or a finger. Returns that element, for its look to be drawn into it.
 */
export function useDraftMarker(
  map: MapLibreMap | null,
  position: Position | null,
  draggable: boolean,
  onMove: (position: Position) => void,
): HTMLElement {
  const [element] = useState(() => document.createElement('div'))
  const markerRef = useRef<InstanceType<typeof MapLibreMarker> | null>(null)
  const onMoveRef = useRef(onMove)
  useEffect(() => {
    onMoveRef.current = onMove
  })
  const placedRef = useRef({ position, draggable })
  useEffect(() => {
    placedRef.current = { position, draggable }
  })
  const shown = position !== null

  useEffect(() => {
    const start = placedRef.current.position
    if (map === null || !shown || start === null) {
      return
    }
    const marker = new MapLibreMarker({ element, anchor: 'bottom', draggable: placedRef.current.draggable })
      .setLngLat([start.longitude, start.latitude])
      .addTo(map)
    marker.on('dragend', () => {
      const { lng, lat } = marker.getLngLat().wrap()
      onMoveRef.current({ longitude: lng, latitude: lat })
    })
    markerRef.current = marker
    return () => {
      marker.remove()
      markerRef.current = null
    }
  }, [map, shown, element])

  useEffect(() => {
    const marker = markerRef.current
    if (marker !== null && position !== null) {
      marker.setLngLat([position.longitude, position.latitude]).setDraggable(draggable)
    }
  }, [position, draggable])

  return element
}
