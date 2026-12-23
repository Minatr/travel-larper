import { Check, Pencil, X } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useRename } from '../hooks/useRename.ts'
import { cn } from '../lib/utils.ts'
import { DISPLAY_NAME_MAX_LENGTH, DISPLAY_NAME_MIN_LENGTH } from '../models/auth.ts'

/**
 * The passport's name field: its printed `label`, a pencil beside the label, and the name, changed in place in its own
 * type and height. Enter or the tick keeps the new one, Escape or the cross brings the old one back; checked by the API
 * as at sign-up. `onEditingChange` says when the field opens and closes, for the page to make room on a phone.
 */
export function NameEditor({
  name,
  label,
  onEditingChange,
}: {
  name: string
  label: string
  onEditingChange: (editing: boolean) => void
}) {
  const { t } = useTranslation()
  const { state, rename, reset } = useRename()
  const [draft, setDraft] = useState<string | null>(null)
  const errorId = useId()

  const edit = (next: string | null) => {
    setDraft(next)
    onEditingChange(next !== null)
  }
  const stop = () => {
    edit(null)
    reset()
  }
  async function save() {
    if (draft === null || draft.trim() === name) {
      stop()
      return
    }
    if (await rename(draft)) {
      edit(null)
    }
  }

  // Beside the label, where there is room: beside the name, it pushed a long one onto two lines on a phone.
  const heading = (
    <dt className="flex h-4 items-center gap-1 text-[0.625rem] tracking-[0.12em] text-card-muted-foreground uppercase">
      {label}
      {draft === null && (
        <button
          type="button"
          onClick={() => edit(name)}
          aria-label={t('profile.identity.rename')}
          className="-my-2 grid size-8 place-items-center rounded-full hover:bg-card-foreground/8 hover:text-card-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Pencil aria-hidden className="size-3.5" />
        </button>
      )}
    </dt>
  )
  const nameClass = 'tag-title mt-0.5 text-2xl leading-none sm:text-[1.625rem]'
  if (draft === null) {
    return (
      <div className="mb-3">
        {heading}
        <dd className={nameClass}>{name}</dd>
      </div>
    )
  }
  const error =
    state.kind === 'invalid'
      ? t('register.errors.invalidDisplayName', { min: DISPLAY_NAME_MIN_LENGTH, max: DISPLAY_NAME_MAX_LENGTH })
      : state.kind === 'failed'
        ? t('profile.identity.renameFailed')
        : null
  return (
    <div className="mb-3">
      {heading}
      <dd className={nameClass}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          {/* Written in the name's own type and height, its buttons beside it: nothing on the page moves. */}
          <span className="flex h-6 items-center gap-1 sm:h-[1.625rem]">
            <input
              // Opened by a click on the pencil: the name is what comes next.
              autoFocus
              value={draft}
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  stop()
                }
              }}
              aria-label={t('profile.identity.name')}
              aria-invalid={error !== null || undefined}
              aria-describedby={error === null ? undefined : errorId}
              className={cn(
                'h-full min-w-0 flex-1 border-b-2 border-dashed border-card-foreground/40 bg-transparent text-[length:inherit] leading-none text-card-foreground uppercase outline-none focus-visible:border-solid focus-visible:border-selection',
                error !== null && 'border-destructive',
              )}
            />
            <button
              type="submit"
              disabled={state.kind === 'saving'}
              aria-label={t('profile.identity.renameSave')}
              className="-my-1 grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
            >
              <Check aria-hidden className="size-4" strokeWidth={3} />
            </button>
            <button
              type="button"
              onClick={stop}
              aria-label={t('profile.places.cancel')}
              className="-my-1 grid size-8 shrink-0 place-items-center rounded-full text-card-muted-foreground hover:bg-card-foreground/8 hover:text-card-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <X aria-hidden className="size-4" />
            </button>
          </span>
          {error !== null && (
            <p
              id={errorId}
              role="alert"
              className="mt-1 font-sans text-xs font-normal tracking-normal normal-case text-destructive"
            >
              {error}
            </p>
          )}
        </form>
      </dd>
    </div>
  )
}
