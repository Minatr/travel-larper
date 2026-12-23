import { ArrowRight, LogOut, ShieldCheck } from 'lucide-react'
import { type FocusEvent, type PointerEvent, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link, NavLink } from 'react-router'

import { useKeyPress } from '../hooks/useKeyPress.ts'
import { useLogOut } from '../hooks/useLogOut.ts'
import { monthYear, passportLine } from '../lib/passport.ts'
import { PROFILE_ICONS } from '../lib/profileIcons.ts'
import { PROFILE_PATH, PROFILE_SECTIONS, PROFILE_SETTINGS_PATH } from '../lib/profileSections.ts'
import { cn } from '../lib/utils.ts'
import { ACCOUNT_PATH, ADMIN_PATH, type CurrentUser } from '../models/auth.ts'
import { AccountStatusMark } from './AccountStatusMark.tsx'
import { PassportPhoto } from './PassportPhoto.tsx'

// The pointer must rest a moment on the edge before the passport comes out: passing by does not darken the screen.
const OPEN_DELAY_MS = 120
// Time to go from the edge to the passport, or to come back, without it closing.
const CLOSE_DELAY_MS = 250

// The sections listed in the passport: the overview is its "My profile" button.
const LISTED_SECTIONS = PROFILE_SECTIONS.filter(({ path }) => path !== PROFILE_PATH)

// A line of the passport: turquoise for the section shown.
const lineClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[0.8125rem] font-medium text-card-foreground hover:bg-card-foreground/[0.07] focus-visible:outline-2 focus-visible:outline-ring [&>svg]:size-4 [&>svg]:shrink-0',
    isActive ? 'bg-selection text-selection-foreground hover:bg-selection' : '[&>svg]:text-card-muted-foreground',
  )

/**
 * The account on a computer: the edge of a passport sticking out on the right of the screen, with the user's photo.
 * Resting the pointer on it (or clicking it, or Enter) brings the whole passport out, the edge staying on its left,
 * over a darkened screen: the way to the profile and its sections, the admin panel and the logout. An account that is
 * not active has no profile yet: its passport leads to the page telling why, with a mark of its status on the photo.
 * It goes back when the pointer leaves it, on Escape, on a click beside it or once a line is chosen. Drawn over
 * everything (portal), outside the header; `gone` hides it with the header's labels.
 */
export function AccountPassport({ user, gone }: { user: CurrentUser; gone: boolean }) {
  const { t } = useTranslation()
  const [openState, setOpen] = useState(false)
  const open = openState && !gone
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const edgeRef = useRef<HTMLButtonElement>(null)
  const timerRef = useRef<number | undefined>(undefined)
  // Whether the mouse is over the passport: a click then keeps it open rather than closing it.
  const hoveredRef = useRef(false)

  const later = (next: boolean, delay: number) => {
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setOpen(next), delay)
  }
  const close = () => {
    window.clearTimeout(timerRef.current)
    setOpen(false)
  }
  useEffect(() => () => window.clearTimeout(timerRef.current), [])
  useKeyPress(
    'Escape',
    () => {
      close()
      edgeRef.current?.focus()
    },
    { enabled: open },
  )

  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') {
      hoveredRef.current = true
      later(true, open ? 0 : OPEN_DELAY_MS)
    }
  }
  const onPointerLeave = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') {
      hoveredRef.current = false
      later(false, CLOSE_DELAY_MS)
    }
  }
  // The keyboard leaving the passport closes it.
  const onBlur = (event: FocusEvent) => {
    if (event.relatedTarget instanceof Node && !rootRef.current?.contains(event.relatedTarget)) {
      close()
    }
  }
  const onEdgeClick = () => {
    if (!open) {
      window.clearTimeout(timerRef.current)
      setOpen(true)
    } else if (!hoveredRef.current) {
      close()
    }
  }

  return createPortal(
    <div className="max-sm:hidden">
      <div
        aria-hidden
        onClick={close}
        className={cn(
          'fixed inset-0 z-40 bg-black/45 transition-opacity duration-200 motion-reduce:transition-none',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />
      <div
        ref={rootRef}
        inert={gone}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onBlur={onBlur}
        className={cn(
          'fixed top-[max(0.75rem,env(safe-area-inset-top))] right-0 z-40 flex items-start transition duration-200 ease-sheet motion-reduce:transition-none',
          open ? 'translate-x-0' : 'translate-x-60 hover:translate-x-[14.625rem]',
          gone && '-translate-y-24 opacity-0',
        )}
      >
        <button
          ref={edgeRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={
            user.status === 'active'
              ? t('nav.account', { name: user.displayName })
              : t('nav.accountInactive', { name: user.displayName, status: t(`account.${user.status}.menu`) })
          }
          onClick={onEdgeClick}
          className="relative flex h-[4.25rem] w-[3.625rem] shrink-0 flex-col gap-1.5 rounded-l-[9px] bg-card pt-2 pl-[0.6875rem] shadow-[-8px_10px_24px_rgb(0_0_0/0.55)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Stitches />
          <PassportPhoto
            displayName={user.displayName}
            photoUrl={user.photoUrl}
            className={cn('size-10 rounded text-xl', open && 'ring-2 ring-selection ring-offset-2 ring-offset-card')}
          />
          {user.status !== 'active' && <AccountStatusMark status={user.status} className="top-0.5 right-0.5" />}
          <span
            aria-hidden
            className="h-1 w-10 bg-[repeating-linear-gradient(90deg,var(--card-muted-foreground)_0_1px,transparent_1px_3px)]"
          />
        </button>
        <PassportPanel id={panelId} user={user} open={open} onChosen={close} />
      </div>
    </div>,
    document.body,
  )
}

function PassportPanel({
  id,
  user,
  open,
  onChosen,
}: {
  id: string
  user: CurrentUser
  open: boolean
  onChosen: () => void
}) {
  const { t, i18n } = useTranslation()
  const logOut = useLogOut()
  const SettingsIcon = PROFILE_ICONS.settings
  // An inactive account has no profile yet: its page of status, the admin panel for an admin, and the logout.
  const active = user.status === 'active'

  return (
    <nav
      id={id}
      inert={!open}
      aria-label={t('accountPassport.title')}
      className="relative w-60 rounded-bl-xl bg-card pr-3 pb-2.5 pl-5 text-card-foreground shadow-[-18px_20px_44px_rgb(0_0_0/0.7)]"
    >
      <Stitches />
      <div className="-mr-3 -ml-5 flex h-[1.875rem] items-center gap-2 border-b border-ink/35 bg-[repeating-radial-gradient(circle_at_100%_0,color-mix(in_srgb,var(--ink)_8%,transparent)_0_1px,transparent_1px_5px)] pl-5 text-[0.5938rem] font-semibold tracking-[0.18em] uppercase">
        <span className="text-ink">{t('accountPassport.title')}</span>
        <span className="tracking-[0.12em] text-card-muted-foreground">{t('app.name')}</span>
      </div>
      <div className="py-2.5">
        <p className="tag-title truncate text-[1.1875rem] leading-none">{user.displayName}</p>
        {user.status === 'active' && user.activatedAt !== undefined && (
          <p className="mt-1 text-[0.71875rem] text-card-muted-foreground">
            {t('profile.since', { date: monthYear(user.activatedAt, i18n.language) })}
          </p>
        )}
        <Link
          to={active ? PROFILE_PATH : ACCOUNT_PATH}
          onClick={onChosen}
          className="mt-2.5 flex h-8 items-center justify-between rounded-md bg-primary pr-2.5 pl-3 text-[0.8125rem] font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {user.status === 'active' ? t('accountPassport.profile') : t(`account.${user.status}.menu`)}
          <ArrowRight aria-hidden className="size-4 text-ink" />
        </Link>
      </div>
      <Perforation />
      {active && (
        <>
          {LISTED_SECTIONS.map(({ section, path }) => {
            const Icon = PROFILE_ICONS[section]
            return (
              <NavLink key={section} to={path} onClick={onChosen} className={lineClass}>
                <Icon aria-hidden />
                {t(`profile.sectionNames.${section}`)}
              </NavLink>
            )
          })}
          <Perforation />
          <NavLink to={PROFILE_SETTINGS_PATH} onClick={onChosen} className={lineClass}>
            <SettingsIcon aria-hidden />
            {t('profile.sectionNames.settings')}
          </NavLink>
        </>
      )}
      {user.role === 'admin' && (
        <NavLink to={ADMIN_PATH} onClick={onChosen} className={lineClass}>
          <ShieldCheck aria-hidden />
          {t('nav.admin')}
        </NavLink>
      )}
      <button
        type="button"
        onClick={() => {
          onChosen()
          logOut()
        }}
        className={lineClass({ isActive: false })}
      >
        <LogOut aria-hidden />
        {t('nav.logout')}
      </button>
      <p
        aria-hidden
        className="mt-2 overflow-hidden font-mono text-[0.5625rem] tracking-widest whitespace-nowrap text-card-muted-foreground"
      >
        {passportLine(user.displayName)}
      </p>
    </nav>
  )
}

// The seam of the booklet, along its left edge: printed decoration, in ink.
function Stitches() {
  return <span aria-hidden className="absolute inset-y-2 left-1 border-l-[1.5px] border-dashed border-ink/55" />
}

function Perforation() {
  return <hr aria-hidden className="my-1.5 border-0 border-t border-dashed border-card-foreground/20" />
}
