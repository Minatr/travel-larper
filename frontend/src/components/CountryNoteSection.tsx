import type { TFunction } from 'i18next'
import { Check, CircleAlert, Hourglass } from 'lucide-react'
import { useId, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../hooks/useAuth.ts'
import { type NoteSaveStatus, useCountryNote } from '../hooks/useCountryNote.ts'
import { cn } from '../lib/utils.ts'
import { COUNTRY_NOTE_MAX_LENGTH } from '../models/country.ts'
import { SignInInvite } from './SignInInvite.tsx'

/** Props of {@link CountryNoteSection}. */
type CountryNoteSectionProps = {
  /** ISO code of the country, upper case. */
  code: string
  /** Small printed label above the section, the panel's style. */
  labelClassName: string
}

/**
 * "My notes" in the country's panel: the user's private note, always shown in full and saved on its own. A visitor is
 * invited to log in; an account not active is told why it cannot keep notes.
 */
export function CountryNoteSection({ code, labelClassName }: CountryNoteSectionProps) {
  const { t } = useTranslation()
  const { state } = useAuth()
  const titleId = useId()

  if (state.status === 'loading') {
    return null
  }
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className={labelClassName}>
        {t('countryNote.title')}
      </h2>
      {state.status === 'anonymous' ? (
        <SignInInvite message={t('countryNote.invite')} />
      ) : state.user.status === 'active' ? (
        <NoteEditor code={code} labelledBy={titleId} />
      ) : (
        <p className="mt-1.5 flex gap-2.5 rounded-lg bg-card-foreground/6 p-2.5 text-[0.8125rem] text-card-muted-foreground">
          {state.user.status === 'pending' ? (
            <Hourglass aria-hidden className="mt-px size-4 shrink-0" />
          ) : (
            <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />
          )}
          {t(`countryNote.inactive.${state.user.status}`)}
        </p>
      )}
    </section>
  )
}

function NoteEditor({ code, labelledBy }: { code: string; labelledBy: string }) {
  const { t } = useTranslation()
  const { state, change } = useCountryNote(code)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const text = state.kind === 'ready' ? state.text : ''

  // The field grows with the note: never a scroll inside it, the panel scrolls instead.
  useLayoutEffect(() => {
    const field = textRef.current
    if (field) {
      field.style.height = 'auto'
      field.style.height = `${field.scrollHeight}px`
    }
  }, [text])

  if (state.kind === 'loading') {
    return (
      <span
        role="status"
        aria-label={t('countryNote.loading')}
        className="mt-1.5 block h-24 animate-pulse rounded-lg bg-card-foreground/10"
      />
    )
  }
  if (state.kind === 'failed') {
    return (
      <p className="mt-1.5 flex gap-2.5 rounded-lg bg-card-foreground/6 p-2.5 text-[0.8125rem] text-card-muted-foreground">
        <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />
        {t('countryNote.unavailable')}
      </p>
    )
  }
  return (
    <>
      {/* The summary's size with a mouse; 16 px on a touch screen, where iOS zooms on a smaller field. */}
      <textarea
        ref={textRef}
        aria-labelledby={labelledBy}
        value={text}
        maxLength={COUNTRY_NOTE_MAX_LENGTH}
        rows={3}
        placeholder={t('countryNote.placeholder')}
        onChange={(event) => change(event.target.value)}
        className="mt-1.5 block w-full resize-none overflow-hidden rounded-lg bg-field px-3 py-2.5 text-base leading-relaxed text-card-foreground pointer-fine:text-sm shadow-[inset_0_0_0_1.5px_rgb(23_25_30/0.18)] placeholder:text-card-muted-foreground focus-visible:shadow-[inset_0_0_0_2px_var(--primary)] focus-visible:outline-none"
      />
      <SaveStatus status={state.status} empty={text.trim() === ''} />
    </>
  )
}

// Polite live region: a screen reader hears "Saved" without being cut off.
function SaveStatus({ status, empty }: { status: NoteSaveStatus | null; empty: boolean }) {
  const { t } = useTranslation()
  const message = statusMessage(t, status, empty)
  return (
    <p
      aria-live="polite"
      className={cn(
        'mt-1.5 flex min-h-5 items-center gap-1.5 text-xs',
        status === 'failed' || status === 'rejected' ? 'text-destructive' : 'text-card-muted-foreground',
      )}
    >
      {status === 'saved' && <Check aria-hidden className="size-3.5" />}
      {message}
    </p>
  )
}

function statusMessage(t: TFunction, status: NoteSaveStatus | null, empty: boolean): string {
  switch (status) {
    case 'saving':
      return t('countryNote.saving')
    case 'saved':
      return empty ? t('countryNote.private') : t('countryNote.saved')
    case 'failed':
      return t('countryNote.failed')
    case 'rejected':
      return t('countryNote.rejected')
    default:
      return t('countryNote.private')
  }
}
