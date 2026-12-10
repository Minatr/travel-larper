import { useEffect, useRef } from 'react'

import type { MapLibreMap } from '../lib/maplibre.ts'
import type { PlaceDraft } from '../lib/placeDraft.ts'

/** Zoom the map comes to, at least, for a new pin to be placed: its neighborhood, the streets around readable. */
const PLACING_ZOOM = 15
/** A cover at least this share of the map's width lies across it (a phone's drawer): the map is free above it. */
const ACROSS_SHARE = 0.6
/** A cover starting this close to the left edge (a computer's panel), in pixels: the map is free right of it. */
const LEFT_EDGE_PX = 40

/**
 * Keeps the pin of a place being added in sight: when it appears, the map glides to it and zooms in (if further out)
 * for it to be placed precisely; at each later step, it glides it back into the part of the map left free by what
 * covers it (elements marked `data-covers-map`: the panel, the drawer, the position's card).
 */
export function useDraftCamera(map: MapLibreMap | null, draft: PlaceDraft | null) {
  const step = draft?.step ?? null
  const previousStepRef = useRef(step)
  const positionRef = useRef(draft?.position ?? null)
  useEffect(() => {
    positionRef.current = draft?.position ?? null
  })

  useEffect(() => {
    const previous = previousStepRef.current
    previousStepRef.current = step
    const position = positionRef.current
    if (map === null || position === null || (step !== 'position' && step !== 'form') || previous === step) {
      return
    }
    map.easeTo({
      center: [position.longitude, position.latitude],
      zoom: previous === 'asking' ? Math.max(map.getZoom(), PLACING_ZOOM) : map.getZoom(),
      offset: freeAreaOffset(map.getContainer()),
    })
  }, [map, step])
}

// How far the middle of the map's free area lies from the map's middle, in pixels.
function freeAreaOffset(container: HTMLElement): [number, number] {
  const map = container.getBoundingClientRect()
  const freeTop = map.top
  let freeBottom = map.bottom
  let freeLeft = map.left
  for (const cover of document.querySelectorAll('[data-covers-map]')) {
    const rect = cover.getBoundingClientRect()
    if (rect.width === 0) {
      continue
    }
    if (rect.width >= map.width * ACROSS_SHARE) {
      freeBottom = Math.min(freeBottom, rect.top)
    } else if (rect.left - map.left < LEFT_EDGE_PX) {
      freeLeft = Math.max(freeLeft, rect.right)
    }
  }
  return [
    (freeLeft + map.right) / 2 - (map.left + map.right) / 2,
    (freeTop + freeBottom) / 2 - (map.top + map.bottom) / 2,
  ]
}
