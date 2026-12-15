import type { MapMouseEvent, MapTouchEvent, Point } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

import type { MapLibreMap } from '../lib/maplibre.ts'
import type { Position } from '../lib/placeDraft.ts'
import type { PlaceDraftControls } from './usePlaceDraft.ts'

/** How long a finger rests on the map before it offers to add a place there, in milliseconds. */
const LONG_PRESS_MS = 500
/** How far a resting finger may slide, in pixels: further, it is moving the map. */
const LONG_PRESS_TOLERANCE_PX = 10
/** Android also fires a right click on a long press: a second offer this soon after is the same gesture. */
const SAME_GESTURE_MS = 800

/**
 * The shortcut to add a place on `map`: a right click (computer) or a long press (phone) offers to add one there,
 * through `controls`. The offer closes when the map is clicked or moved. While waiting for a point (chosen from the
 * search bar), a click puts the pin there at once. Off while a place is being placed or named.
 */
export function usePlaceShortcut(map: MapLibreMap | null, controls: PlaceDraftControls) {
  const controlsRef = useRef(controls)
  useEffect(() => {
    controlsRef.current = controls
  })

  // A crosshair while waiting for a point: the next click puts the pin.
  const picking = controls.draft?.step === 'picking'
  useEffect(() => {
    if (map === null || !picking) {
      return
    }
    map.getCanvas().style.cursor = 'crosshair'
    return () => {
      map.getCanvas().style.cursor = ''
    }
  }, [map, picking])

  useEffect(() => {
    if (map === null) {
      return
    }
    let pressTimer: number | undefined
    let pressStart: Point | null = null
    let lastOffer = -Infinity
    let touching = false
    // Lifting the finger after a long press is a click for MapLibre: it must not close the offer it just opened.
    let ignoreNextClick = false

    const offer = (event: MapMouseEvent | MapTouchEvent) => {
      const { draft, ask } = controlsRef.current
      const now = performance.now()
      if ((draft !== null && draft.step !== 'asking') || now - lastOffer < SAME_GESTURE_MS) {
        return
      }
      lastOffer = now
      ignoreNextClick = touching
      // Still drifting from a throw: stopped, so that the offer stays on the spot it points at.
      map.stop()
      // Wrapped: past the antimeridian, MapLibre counts on beyond 180°.
      const { lng, lat } = event.lngLat.wrap()
      ask({ longitude: lng, latitude: lat }, { x: event.point.x, y: event.point.y })
    }
    const cancelPress = () => {
      window.clearTimeout(pressTimer)
      pressStart = null
    }
    const onTouchEnd = () => {
      cancelPress()
      touching = false
    }
    const closeOffer = () => {
      if (controlsRef.current.draft?.step === 'asking') {
        controlsRef.current.cancel()
      }
    }

    const onContextMenu = (event: MapMouseEvent) => {
      // The browser's own menu would cover the offer.
      event.originalEvent.preventDefault()
      offer(event)
    }
    const onClick = (event: MapMouseEvent) => {
      if (ignoreNextClick) {
        ignoreNextClick = false
      } else if (controlsRef.current.draft?.step === 'picking') {
        controlsRef.current.placeAt(positionOf(event))
      } else {
        closeOffer()
      }
    }
    const onTouchStart = (event: MapTouchEvent) => {
      cancelPress()
      touching = true
      ignoreNextClick = false
      // Two fingers are zooming.
      if (event.originalEvent.touches.length === 1) {
        pressStart = event.point
        pressTimer = window.setTimeout(() => offer(event), LONG_PRESS_MS)
      }
    }
    const onTouchMove = (event: MapTouchEvent) => {
      if (pressStart !== null && event.point.dist(pressStart) > LONG_PRESS_TOLERANCE_PX) {
        cancelPress()
      }
    }

    map.on('contextmenu', onContextMenu)
    map.on('touchstart', onTouchStart)
    map.on('touchmove', onTouchMove)
    map.on('touchend', onTouchEnd)
    map.on('touchcancel', onTouchEnd)
    map.on('click', onClick)
    map.on('movestart', closeOffer)
    return () => {
      cancelPress()
      map.off('contextmenu', onContextMenu)
      map.off('touchstart', onTouchStart)
      map.off('touchmove', onTouchMove)
      map.off('touchend', onTouchEnd)
      map.off('touchcancel', onTouchEnd)
      map.off('click', onClick)
      map.off('movestart', closeOffer)
    }
  }, [map])
}

// Wrapped: past the antimeridian, MapLibre counts on beyond 180°.
function positionOf(event: MapMouseEvent | MapTouchEvent): Position {
  const { lng, lat } = event.lngLat.wrap()
  return { longitude: lng, latitude: lat }
}
