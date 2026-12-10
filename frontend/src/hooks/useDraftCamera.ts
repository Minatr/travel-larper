import { useEffect, useRef } from 'react'

import type { MapLibreMap } from '../lib/maplibre.ts'
import { type PlaceDraft, placedDraft } from '../lib/placeDraft.ts'
import { PLACE_ZOOM } from '../lib/placePins.ts'
import { PHONE_MAX_WIDTH_PX } from '../lib/screen.ts'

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
  const position = placedDraft(draft)?.position ?? null
  const positionRef = useRef(position)
  useEffect(() => {
    positionRef.current = position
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
      zoom: previous === 'asking' || previous === 'picking' ? Math.max(map.getZoom(), PLACE_ZOOM) : map.getZoom(),
      offset: freeAreaOffset(map.getContainer()),
    })
  }, [map, step])
}

/**
 * How far the middle of the map's free area lies from the map's middle, in pixels: the part of the map that nothing
 * marked `data-covers-map` hides.
 */
export function freeAreaOffset(container: HTMLElement): [number, number] {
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

/** On a phone, a chosen place shows this share of the screen's height above its middle: clear of the drawer. */
const PHONE_PLACE_RAISE_SHARE = 0.15

/**
 * Where a chosen place shows, as an offset from the map's middle in pixels: in the middle of the screen on a computer,
 * a little higher on a phone, where the drawer rises over the bottom.
 */
export function placeOffset(container: HTMLElement): [number, number] {
  const { clientWidth, clientHeight } = container
  return clientWidth < PHONE_MAX_WIDTH_PX ? [0, -clientHeight * PHONE_PLACE_RAISE_SHARE] : [0, 0]
}
