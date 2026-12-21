/**
 * The sections of the profile's booklet (ProfilePage), one per address, each opening on two pages (BookSpread). The
 * overview and the settings have their content; the rest says what will come.
 */

import { LogOut, Send, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { DeleteAccountForm } from '../components/DeleteAccountForm.tsx'
import { LanguagePicker } from '../components/LanguagePicker.tsx'

import { PassportIdentity } from '../components/PassportIdentity.tsx'
import { PasswordSetting } from '../components/PasswordSetting.tsx'
import { BookSpread, PageHeader } from '../components/ProfileBook.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { useLogOut } from '../hooks/useLogOut.ts'
import { PAGE_OUTLINE_BUTTON } from '../lib/paperStyles.ts'
import { ADMIN_PATH } from '../models/auth.ts'

/** The overview: the passport's identity page, then the next departure. */
export function ProfileOverviewPage() {
  const { t } = useTranslation()
  const { state } = useAuth()
  if (state.status !== 'authenticated') {
    return null
  }

  return (
    <BookSpread
      left={<PassportIdentity user={state.user} />}
      right={
        <>
          <PageHeader title={t('profile.nextDeparture.label')} />
          <NextDepartureTicket />
        </>
      }
    />
  )
}

/** The trips: not there yet. */
export function ProfileTripsPage() {
  const { t } = useTranslation()
  return (
    <BookSpread
      left={
        <>
          <PageHeader title={t('profile.sectionNames.trips')} as="h1" />
          <div className="mx-auto mt-6 flex w-full max-w-xs -rotate-1 flex-col items-center rounded-lg border-2 border-dashed border-card-foreground/25 px-4 py-10 text-center">
            <p className="tag-title text-2xl">{t('profile.trips.empty')}</p>
            <p className="mt-1.5 text-sm text-card-muted-foreground">{t('profile.trips.emptyHint')}</p>
          </div>
        </>
      }
      right={<Soon>{t('profile.trips.soon')}</Soon>}
    />
  )
}

// TODO(TL-25): every place of the user, as a register across the two pages.
/** All the places of the user, every country together. */
export function ProfilePlacesPage() {
  const { t } = useTranslation()
  return (
    <BookSpread
      left={
        <>
          <PageHeader title={t('profile.sectionNames.places')} as="h1" />
          <Soon>{t('profile.places.soon')}</Soon>
        </>
      }
      right={null}
    />
  )
}

// TODO(TL-25): the map and the register of the countries.
/** The countries the user has been to. */
export function ProfileCountriesPage() {
  const { t } = useTranslation()
  return (
    <BookSpread
      left={
        <>
          <PageHeader title={t('profile.sectionNames.countries')} as="h1" />
          <Soon>{t('profile.countries.soon')}</Soon>
        </>
      }
      right={null}
    />
  )
}

/**
 * The settings: the preferences on the left; the account on the right, with its password, the admin panel, the logout
 * and its deletion (not for an admin, deleted on the server only).
 */
export function ProfileSettingsPage() {
  const { t } = useTranslation()
  const { state } = useAuth()
  const logOut = useLogOut()
  const [deleting, setDeleting] = useState(false)
  if (state.status !== 'authenticated') {
    return null
  }
  const { user } = state

  return (
    <BookSpread
      left={
        <>
          <PageHeader title={t('profile.settings.preferences')} as="h1" />
          <LanguagePicker />
        </>
      }
      right={
        <>
          <PageHeader title={t('profile.settings.account')} />
          <p className="text-[0.625rem] tracking-[0.12em] text-card-muted-foreground uppercase">
            {t('profile.settings.email')}
          </p>
          <p className="mt-0.5 mb-5 text-sm break-all">{user.email}</p>
          <PasswordSetting />
          <div className="mt-auto pt-6">
            {deleting ? (
              <DeleteAccountForm onCancel={() => setDeleting(false)} />
            ) : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-dashed border-card-foreground/20 pt-3">
                {user.role === 'admin' && (
                  <Link to={ADMIN_PATH} className={PAGE_OUTLINE_BUTTON}>
                    <ShieldCheck aria-hidden className="size-4" />
                    {t('nav.admin')}
                  </Link>
                )}
                <button type="button" onClick={logOut} className={PAGE_OUTLINE_BUTTON}>
                  <LogOut aria-hidden className="size-4" />
                  {t('nav.logout')}
                </button>
                {user.role !== 'admin' && (
                  <button
                    type="button"
                    onClick={() => setDeleting(true)}
                    className="ml-auto min-h-10 text-sm font-semibold text-destructive underline underline-offset-2"
                  >
                    {t('deleteAccount.open')}
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      }
    />
  )
}

function Soon({ children }: { children: string }) {
  return <p className="text-sm leading-relaxed text-card-muted-foreground">{children}</p>
}

// The next trip, as a ticket taped on the page: an invitation until the trips exist.
function NextDepartureTicket() {
  const { t } = useTranslation()

  return (
    <div className="relative mx-1 mt-2 -rotate-1">
      <div className="flex overflow-hidden rounded-md bg-card shadow-[0_8px_18px_rgb(0_0_0/0.25)]">
        <div className="flex w-16 shrink-0 items-center justify-center bg-primary text-primary-foreground sm:w-20">
          <Send aria-hidden className="size-6" />
        </div>
        <div className="min-w-0 flex-1 border-l-2 border-dashed border-card-foreground/30 px-4 py-3">
          <p className="tag-title text-xl leading-none sm:text-2xl">{t('profile.nextDeparture.empty')}</p>
          <p className="mt-1.5 text-xs text-card-muted-foreground sm:text-sm">{t('profile.nextDeparture.hint')}</p>
        </div>
      </div>
      <Tape className="-top-2 -left-3 -rotate-[24deg]" />
      <Tape className="-right-3 -bottom-2 -rotate-[20deg]" />
    </div>
  )
}

// A strip of tape holding the ticket on the page.
function Tape({ className }: { className: string }) {
  return (
    <span aria-hidden className={`absolute h-5 w-16 bg-field/60 shadow-[0_1px_2px_rgb(0_0_0/0.15)] ${className}`} />
  )
}
