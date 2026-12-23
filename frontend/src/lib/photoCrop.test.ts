import { describe, expect, it } from 'vitest'

import { centeredView, cropSquare, MAX_PHOTO_ZOOM, panView, zoomView } from './photoCrop.ts'

// A landscape photo, shown in a window of 300 pixels: at zoom 1 its height fills the window, scale 0.25.
const landscape = { width: 1600, height: 1200 }
const viewport = 300

describe('photo crop', () => {
  it('starts centered, the smaller side filling the window', () => {
    const view = centeredView(landscape, viewport)

    expect(view).toEqual({ zoom: 1, x: -50, y: 0 })
    expect(cropSquare(view, landscape, viewport)).toEqual({ x: 200, y: 0, side: 1200 })
  })

  it('moves with a drag, never past the edges of the image', () => {
    const start = centeredView(landscape, viewport)

    expect(panView(start, 30, 0, landscape, viewport)).toEqual({ zoom: 1, x: -20, y: 0 })
    // The left edge reached: the window shows the left of the photo, no gap.
    expect(panView(start, 500, 40, landscape, viewport)).toEqual({ zoom: 1, x: 0, y: 0 })
    expect(panView(start, -500, 0, landscape, viewport)).toEqual({ zoom: 1, x: -100, y: 0 })
  })

  it('zooms on the center of the window, within bounds', () => {
    const zoomed = zoomView(centeredView(landscape, viewport), 2, landscape, viewport)

    // The same center (the photo's middle), a square half as large.
    expect(cropSquare(zoomed, landscape, viewport)).toEqual({ x: 500, y: 300, side: 600 })
    expect(zoomView(zoomed, 10, landscape, viewport).zoom).toBe(MAX_PHOTO_ZOOM)
    expect(zoomView(zoomed, 0.2, landscape, viewport)).toEqual(centeredView(landscape, viewport))
  })
})
