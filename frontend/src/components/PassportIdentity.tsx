import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { languageName, monthYear, passportLine, passportNumber, signatureCode } from '../lib/passport.ts'
import { cn } from '../lib/utils.ts'
import type { CurrentUser } from '../models/auth.ts'
import { PageHeader } from './ProfileBook.tsx'
import { NameEditor } from './NameEditor.tsx'
import { PassportPhoto } from './PassportPhoto.tsx'
import { PhotoEditor } from './PhotoEditor.tsx'

/**
 * The identity page of the profile's booklet, laid out like a real passport's: the photo, changed from its corner, the
 * fields under their printed labels, the signature in a barcode and the machine-readable lines at the bottom.
 */
export function PassportIdentity({ user }: { user: CurrentUser }) {
  const { t, i18n } = useTranslation()
  // On a phone the name being changed takes the stamp's room: it is only decoration.
  const [renaming, setRenaming] = useState(false)

  return (
    <>
      <PageHeader title={t('profile.identity.title')} aside={t('app.name')} as="h1" />
      <div className="flex flex-wrap gap-x-6 gap-y-4">
        <div className="relative self-start">
          <PassportPhoto
            displayName={user.displayName}
            photoUrl={user.photoUrl}
            className="size-26 text-5xl shadow-[0_0_0_4px_var(--field),0_0_0_5px_rgb(23_25_30/0.15)] sm:size-36 sm:text-7xl"
          />
          <PhotoEditor user={user} />
        </div>
        <dl className="min-w-0 flex-1">
          <NameEditor name={user.displayName} label={t('profile.identity.name')} onEditingChange={setRenaming} />
          {user.activatedAt !== undefined && (
            <Field label={t('profile.identity.since')}>{monthYear(user.activatedAt, i18n.language)}</Field>
          )}
          <Field label={t('profile.identity.number')} computerOnly>
            {passportNumber(user.id)}
          </Field>
          <Field label={t('profile.identity.language')} computerOnly>
            {languageName(i18n.language)}
          </Field>
        </dl>
        {user.activatedAt !== undefined && <ApprovalStamp date={user.activatedAt} hidden={renaming} />}
      </div>
      <div className="mt-6 max-lg:hidden">
        <p className="text-[0.625rem] tracking-[0.12em] text-card-muted-foreground uppercase">
          {t('profile.identity.signature')}
        </p>
        <p aria-hidden className="mt-1 font-[family-name:var(--font-barcode)] text-4xl leading-none">
          {signatureCode(user.displayName)}
        </p>
      </div>
      <p
        aria-hidden
        className="mt-auto overflow-hidden border-t max-lg:hidden border-dashed border-card-foreground/20 pt-3 font-mono text-[0.6875rem] leading-relaxed tracking-[0.16em] whitespace-nowrap text-card-muted-foreground"
      >
        {passportLine(user.displayName)}
        <br />
        {passportNumber(user.id).replace(/ /g, '')}
      </p>
    </>
  )
}

// The details that only dress the page (number, language, signature, machine-readable lines) stay on a computer: a
// phone goes to the point.
function Field({
  label,
  computerOnly = false,
  children,
}: {
  label: string
  computerOnly?: boolean
  children: ReactNode
}) {
  return (
    <div className={cn('mb-3', computerOnly && 'max-lg:hidden')}>
      <dt className="text-[0.625rem] tracking-[0.12em] text-card-muted-foreground uppercase">{label}</dt>
      <dd className="tag-title mt-0.5 text-lg">{children}</dd>
    </div>
  )
}

// The app's round stamp, dated from the approval: decoration, in ink. It sits in the empty space right of the fields,
// clear of the photo; the fields shrink beside it, so a long name wraps instead of running under it.
function ApprovalStamp({ date, hidden }: { date: string; hidden: boolean }) {
  const { t } = useTranslation()
  const stamped = new Date(date)
  const month = String(stamped.getMonth() + 1).padStart(2, '0')

  return (
    <span
      aria-hidden
      className={cn(
        'mt-2 mr-1 flex size-16 shrink-0 self-start lg:mt-6 lg:mr-6 lg:size-24 -rotate-16 flex-col items-center justify-center rounded-full border-2 border-ink text-ink opacity-85 mix-blend-multiply',
        hidden && 'max-lg:hidden',
      )}
    >
      <span className="text-[0.375rem] font-bold tracking-[0.08em] whitespace-nowrap uppercase lg:text-[0.5rem]">
        {t('app.name')}
      </span>
      <span className="tag-title text-sm leading-tight lg:text-xl">{t('profile.identity.approved')}</span>
      <span className="text-[0.375rem] font-bold tracking-[0.08em] lg:text-[0.5rem]">
        {month} · {stamped.getFullYear()}
      </span>
    </span>
  )
}
