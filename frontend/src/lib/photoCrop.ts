/**
 * The square crop of a profile photo: where the image sits behind a square window, and which part of it the window
 * shows. The image always covers the window, so the photo has no empty border.
 */

/** Size of the image, in its own pixels. */
export type ImageSize = { width: number; height: number }

/**
 * How the image shows behind the window `viewport` pixels wide: `zoom` from 1 (the image just covers the window) to
 * MAX_PHOTO_ZOOM, and the image's top-left corner at `x`, `y` in the window (zero or less).
 */
export type CropView = { zoom: number; x: number; y: number }

/** How far one can zoom in on the image. */
export const MAX_PHOTO_ZOOM = 4

/** The side of the photo sent, in pixels: sharp on the profile, light to send. */
export const PHOTO_SIDE = 512

/** Scale from the image's pixels to the window's, at zoom 1: the smaller side of the image fills the window. */
function coverScale(image: ImageSize, viewport: number): number {
  return viewport / Math.min(image.width, image.height)
}

/** Scale from the image's pixels to the window's, at the view's zoom. */
export function viewScale(view: CropView, image: ImageSize, viewport: number): number {
  return coverScale(image, viewport) * view.zoom
}

/** Keeps the image over the whole window: no gap on any side. */
function clamp(view: CropView, image: ImageSize, viewport: number): CropView {
  const scale = viewScale(view, image, viewport)
  const minX = viewport - image.width * scale
  const minY = viewport - image.height * scale
  return { zoom: view.zoom, x: Math.min(0, Math.max(minX, view.x)), y: Math.min(0, Math.max(minY, view.y)) }
}

/** The image centered, just covering the window: where the user starts. */
export function centeredView(image: ImageSize, viewport: number): CropView {
  const scale = coverScale(image, viewport)
  return { zoom: 1, x: (viewport - image.width * scale) / 2, y: (viewport - image.height * scale) / 2 }
}

/** The image moved by `dx`, `dy` window pixels (a drag), as far as it still covers the window. */
export function panView(view: CropView, dx: number, dy: number, image: ImageSize, viewport: number): CropView {
  return clamp({ ...view, x: view.x + dx, y: view.y + dy }, image, viewport)
}

/** The image zoomed to `zoom` (bounded), the point at the center of the window staying there. */
export function zoomView(view: CropView, zoom: number, image: ImageSize, viewport: number): CropView {
  const nextZoom = Math.min(MAX_PHOTO_ZOOM, Math.max(1, zoom))
  const scale = viewScale(view, image, viewport)
  const nextScale = coverScale(image, viewport) * nextZoom
  // The image pixel under the window's center.
  const centerX = (viewport / 2 - view.x) / scale
  const centerY = (viewport / 2 - view.y) / scale
  return clamp(
    { zoom: nextZoom, x: viewport / 2 - centerX * nextScale, y: viewport / 2 - centerY * nextScale },
    image,
    viewport,
  )
}

/** The square of the image the window shows, in the image's own pixels: what the photo keeps. */
export function cropSquare(view: CropView, image: ImageSize, viewport: number): { x: number; y: number; side: number } {
  const scale = viewScale(view, image, viewport)
  // 0 - x rather than -x: an image at the very edge gives 0, not -0.
  return { x: (0 - view.x) / scale, y: (0 - view.y) / scale, side: viewport / scale }
}
