import { useState } from 'react'

import { cropSquare, type CropView, PHOTO_SIDE } from '../lib/photoCrop.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { type PreferencesResult, removePhoto, uploadPhoto } from '../services/account.ts'
import { useAuth } from './useAuth.ts'

// The browser's canvas encodes JPEG everywhere, Safari included; the server encodes it again anyway.
const PHOTO_TYPE = 'image/jpeg'
const PHOTO_QUALITY = 0.9

/** Why a change of the photo failed. */
export type PhotoFailure = ApiErrorCode | 'unreachable'

/** State of the photo editor's actions. */
export type PhotoState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'failed'; reason: PhotoFailure }

/**
 * Saves the photo as cropped in the editor, or removes it. The square shown is drawn at PHOTO_SIDE pixels and sent
 * as a JPEG; drawing it on a canvas drops whatever the file carried besides the pixels (GPS position, camera). Each
 * action tells whether it succeeded, so the editor can close.
 */
export function useProfilePhoto() {
  const { refreshed } = useAuth()
  const [state, setState] = useState<PhotoState>({ kind: 'idle' })

  async function run(action: () => Promise<PreferencesResult>): Promise<boolean> {
    setState({ kind: 'saving' })
    try {
      const result = await action()
      if (!result.ok) {
        setState({ kind: 'failed', reason: result.code })
        return false
      }
      refreshed(result.user)
      setState({ kind: 'idle' })
      return true
    } catch (error: unknown) {
      console.error('change photo failed', error)
      setState({ kind: 'failed', reason: 'unreachable' })
      return false
    }
  }

  function save(image: HTMLImageElement, view: CropView, viewport: number): Promise<boolean> {
    return run(async () => {
      const size = { width: image.naturalWidth, height: image.naturalHeight }
      return uploadPhoto(await drawSquare(image, cropSquare(view, size, viewport)))
    })
  }

  return { state, save, remove: () => run(removePhoto), reset: () => setState({ kind: 'idle' }) }
}

function drawSquare(image: HTMLImageElement, square: { x: number; y: number; side: number }): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = PHOTO_SIDE
  canvas.height = PHOTO_SIDE
  const context = canvas.getContext('2d')
  if (context === null) {
    return Promise.reject(new Error('no 2D canvas'))
  }
  context.imageSmoothingQuality = 'high'
  // JPEG has no transparency: what an image leaves empty (a PNG's background) would turn black. Paper instead, the
  // colour around the photo on the passport.
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--card')
  context.fillRect(0, 0, PHOTO_SIDE, PHOTO_SIDE)
  context.drawImage(image, square.x, square.y, square.side, square.side, 0, 0, PHOTO_SIDE, PHOTO_SIDE)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob === null ? reject(new Error('canvas gave no image')) : resolve(blob)),
      PHOTO_TYPE,
      PHOTO_QUALITY,
    )
  })
}
