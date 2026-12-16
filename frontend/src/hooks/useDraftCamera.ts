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
 * for it to be placed precisely; at each later step, it glides it back to the middle of the screen, as a chosen place
 * (above what covers the bottom of a phone: the drawer, the position's card). A place being changed is already in
 * view where its sheet showed it: the map only moves if what covers it now (`data-covers-map`) hides its pin.
 */
export function useDraftCamera(map: MapLibreMap | null, draft: PlaceDraft | null) {
  const step = draft?.step ?? null
  const previousStepRef = useRef(step)
  const placed = placedDraft(draft)
  const position = placed?.position ?? null
  const positionRef = useRef(position)
  const editing = placed?.editing !== undefined
  const editingRef = useRef(editing)
  useEffect(() => {
    positionRef.current = position
    editingRef.current = editing
  })

  useEffect(() => {
    const previous = previousStepRef.current
    previousStepRef.current = step
    const position = positionRef.current
    if (map === null || position === null || (step !== 'position' && step !== 'form') || previous === step) {
      return
    }
    // Straight to its position: a place found by the search, which the map glides to as a chosen place
    // (usePlaceFocus), across to a distant territory if need be.
    if (previous === null && step === 'position') {
      return
    }
    const container = map.getContainer()
    if (editingRef.current && isInFreeArea(container, map.project([position.longitude, position.latitude]))) {
      return
    }
    map.easeTo({
      center: [position.longitude, position.latitude],
      zoom: previous === 'asking' || previous === 'picking' ? Math.max(map.getZoom(), PLACE_ZOOM) : map.getZoom(),
      offset: draftOffset(container),
    })
  }, [map, step])
}

/** The part of the map that nothing marked `data-covers-map` hides, in pixels from the map's top left corner. */
interface FreeArea {
  left: number
  right: number
  top: number
  bottom: number
}

// Where the pin shows, from the map's middle in pixels: in the middle of the screen, never shifted beside the panel
// (decided); only raised above what lies across the bottom of a phone.
function draftOffset(container: HTMLElement): [number, number] {
  const free = freeArea(container)
  return [0, (free.top + free.bottom - container.clientHeight) / 2]
}

// Whether a point of the map, in pixels from its top left corner, shows in its free area.
function isInFreeArea(container: HTMLElement, point: { x: number; y: number }): boolean {
  const free = freeArea(container)
  return point.x >= free.left && point.x <= free.right && point.y >= free.top && point.y <= free.bottom
}

function freeArea(container: HTMLElement): FreeArea {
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
  return { left: freeLeft - map.left, right: map.width, top: freeTop - map.top, bottom: freeBottom - map.top }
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
