import type { TFunction } from 'i18next'
import { Camera, ZoomIn, ZoomOut } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { type ChangeEvent, type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { type PhotoFailure, useProfilePhoto } from '../hooks/useProfilePhoto.ts'
import { PAGE_OUTLINE_BUTTON } from '../lib/paperStyles.ts'
import {
  centeredView,
  type CropView,
  type ImageSize,
  MAX_PHOTO_ZOOM,
  panView,
  viewScale,
  zoomView,
} from '../lib/photoCrop.ts'
import type { CurrentUser } from '../models/auth.ts'
import { PassportPhoto } from './PassportPhoto.tsx'
import { Button } from './ui/button.tsx'

// The side of the crop window, in pixels: it fits a phone's screen with the dialog's margins.
const VIEWPORT = 272
// How far an arrow key moves the image, and how much the wheel zooms per pixel scrolled.
const KEY_STEP = 12
const WHEEL_ZOOM = 0.002
const ZOOM_STEP = 0.01

/** An image chosen on the device, loaded, with the address the browser gave it. */
type Picked = { url: string; image: HTMLImageElement; size: ImageSize }

/**
 * The button in the corner of the passport photo, and the dialog it opens: the photo as it is, then, once an image is
 * chosen, a square window to place it in, by dragging it (or with the arrow keys) and zooming. Removing the photo
 * brings back the initial.
 */
export function PhotoEditor({ user }: { user: CurrentUser }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label={t('profile.photo.change')}
        className="absolute -right-2.5 -bottom-2.5 flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md ring-2 ring-card hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Camera aria-hidden className="size-4.5" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-1/2 rounded-lg bg-card p-5 text-card-foreground shadow-xl focus-visible:outline-none">
          <Dialog.Title className="tag-title text-xl">{t('profile.photo.title')}</Dialog.Title>
          <Dialog.Description className="mt-1 mb-4 text-sm text-card-muted-foreground">
            {t('profile.photo.hint')}
          </Dialog.Description>
          <PhotoEditorBody user={user} onDone={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function PhotoEditorBody({ user, onDone }: { user: CurrentUser; onDone: () => void }) {
  const { t } = useTranslation()
  const { state, save, remove, reset } = useProfilePhoto()
  const [picked, setPicked] = useState<Picked | null>(null)
  const [view, setView] = useState<CropView>({ zoom: 1, x: 0, y: 0 })
  const [unreadable, setUnreadable] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // The address of a chosen image holds it in memory until given back.
  useEffect(() => {
    if (picked === null) {
      return
    }
    return () => URL.revokeObjectURL(picked.url)
  }, [picked])

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // The same file can be chosen again after a cancel.
    event.target.value = ''
    if (file === undefined) {
      return
    }
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      const size = { width: image.naturalWidth, height: image.naturalHeight }
      reset()
      setUnreadable(false)
      setPicked({ url, image, size })
      setView(centeredView(size, VIEWPORT))
    }
    // A format the browser cannot show, such as HEIC outside Safari.
    image.onerror = () => {
      URL.revokeObjectURL(url)
      setUnreadable(true)
    }
    image.src = url
  }

  async function act(action: () => Promise<boolean>) {
    if (await action()) {
      onDone()
    }
  }

  const saving = state.kind === 'saving'

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        aria-label={t('profile.photo.choose')}
        className="sr-only"
        tabIndex={-1}
        onChange={choose}
      />
      {picked === null ? (
        <div className="flex justify-center">
          <PassportPhoto
            displayName={user.displayName}
            photoUrl={user.photoUrl}
            className="size-40 text-7xl shadow-[0_0_0_4px_var(--field),0_0_0_5px_rgb(23_25_30/0.15)]"
          />
        </div>
      ) : (
        <CropWindow picked={picked} view={view} onChange={setView} />
      )}
      {unreadable && <Message>{t('profile.photo.errors.unreadable')}</Message>}
      {state.kind === 'failed' && <Message>{errorMessage(t, state.reason)}</Message>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {picked === null ? (
          <Button type="button" onClick={() => fileRef.current?.click()} className="min-h-10 px-4 font-semibold">
            {t('profile.photo.choose')}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void act(() => save(picked.image, view, VIEWPORT))}
              className="min-h-10 px-4 font-semibold"
            >
              {saving ? t('profile.photo.saving') : t('profile.photo.save')}
            </Button>
            <button type="button" onClick={() => fileRef.current?.click()} className={PAGE_OUTLINE_BUTTON}>
              {t('profile.photo.chooseAnother')}
            </button>
          </>
        )}
        <Dialog.Close asChild>
          <Button
            type="button"
            variant="ghost"
            className="min-h-10 px-3 font-semibold text-card-foreground hover:bg-card-foreground/[0.06] hover:text-card-foreground"
          >
            {t('profile.photo.cancel')}
          </Button>
        </Dialog.Close>
      </div>
      {picked === null && user.photoUrl !== undefined && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void act(remove)}
          className="mt-3 min-h-10 text-sm font-semibold text-destructive underline underline-offset-2"
        >
          {t('profile.photo.remove')}
        </button>
      )}
    </>
  )
}

// The square window over the chosen image: drag it, or move it with the arrow keys; zoom with the slider or the wheel.
function CropWindow({
  picked,
  view,
  onChange,
}: {
  picked: Picked
  view: CropView
  onChange: (view: CropView) => void
}) {
  const { t } = useTranslation()
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const scale = viewScale(view, picked.size, VIEWPORT)
  const pan = (dx: number, dy: number) => onChange(panView(view, dx, dy, picked.size, VIEWPORT))
  const zoom = (next: number) => onChange(zoomView(view, next, picked.size, VIEWPORT))

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { x: event.clientX, y: event.clientY }
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const last = dragRef.current
    if (last === null) {
      return
    }
    dragRef.current = { x: event.clientX, y: event.clientY }
    pan(event.clientX - last.x, event.clientY - last.y)
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [KEY_STEP, 0],
      ArrowRight: [-KEY_STEP, 0],
      ArrowUp: [0, KEY_STEP],
      ArrowDown: [0, -KEY_STEP],
    }
    const move = moves[event.key]
    if (move !== undefined) {
      event.preventDefault()
      pan(...move)
    }
  }

  return (
    <>
      <div
        role="group"
        tabIndex={0}
        aria-label={t('profile.photo.cropArea')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (dragRef.current = null)}
        onPointerCancel={() => (dragRef.current = null)}
        onWheel={(event) => zoom(view.zoom * (1 - event.deltaY * WHEEL_ZOOM))}
        onKeyDown={onKeyDown}
        style={{ width: VIEWPORT, height: VIEWPORT }}
        className="relative mx-auto cursor-grab touch-none overflow-hidden rounded-md bg-card-foreground/10 ring-1 ring-card-foreground/20 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:cursor-grabbing"
      >
        <img
          src={picked.url}
          alt=""
          draggable={false}
          style={{
            width: picked.size.width * scale,
            height: picked.size.height * scale,
            transform: `translate(${view.x}px, ${view.y}px)`,
          }}
          className="pointer-events-none absolute top-0 left-0 max-w-none"
        />
      </div>
      <label className="mx-auto mt-3 flex items-center gap-2" style={{ width: VIEWPORT }}>
        <ZoomOut aria-hidden className="size-4 shrink-0 text-card-muted-foreground" />
        <span className="sr-only">{t('profile.photo.zoom')}</span>
        <input
          type="range"
          min={1}
          max={MAX_PHOTO_ZOOM}
          step={ZOOM_STEP}
          value={view.zoom}
          onChange={(event) => zoom(Number(event.target.value))}
          className="min-h-11 flex-1 accent-primary [color-scheme:light]"
        />
        <ZoomIn aria-hidden className="size-4 shrink-0 text-card-muted-foreground" />
      </label>
    </>
  )
}

function Message({ children }: { children: string }) {
  return (
    <p role="alert" className="mt-3 text-sm text-destructive">
      {children}
    </p>
  )
}

function errorMessage(t: TFunction, reason: PhotoFailure): string {
  switch (reason) {
    case 'invalid_photo':
      return t('profile.photo.errors.invalid')
    case 'photos_unavailable':
      return t('profile.photo.errors.unavailable')
    case 'rate_limited':
      return t('register.errors.rateLimited')
    case 'unreachable':
      return t('register.errors.unreachable')
    default:
      return t('register.errors.generic')
  }
}
