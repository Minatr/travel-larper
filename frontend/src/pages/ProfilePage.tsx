import { ArrowLeft } from 'lucide-react'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe.ts'
import { PROFILE_PATH, PROFILE_TABS, type ProfilePage as Page, profileTabIndex } from '../lib/profileSections.ts'
import { cn } from '../lib/utils.ts'

// Blank sheets flipped by when jumping several tabs: one per tab passed over, a few at most, this far apart.
const MAX_SHEETS = 3
const SHEET_GAP_MS = 80
// How long a page takes to turn (index.css, page-turn-next and page-turn-previous).
const TURN_MS = 450

// The colors of the dividers' card, from the first tab to the settings: kraft, darker and darker.
const DIVIDER_COLORS: Record<Page, string> = {
  overview: 'bg-[#ded3bc]',
  trips: 'bg-[#d3c6aa]',
  places: 'bg-[#c9ba9b]',
  countries: 'bg-[#bfb08e]',
  settings: 'bg-[#b5a684]',
}

/**
 * The profile of the user (active accounts only, RequireActiveAccount), as a passport booklet lying open on the dark
 * desk: the section of the URL inside (two pages, BookSpread), and paper dividers to change section. On a computer they
 * stick out of the booklet's edge; on a phone they line its top, and a finger swipes from one to the next. Changing
 * section turns the page.
 */
export function ProfilePage() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const index = profileTabIndex(pathname)
  // Which way the page turns, and how many blank sheets fly by first: forward to a tab further on, back to one before.
  // Updated while rendering, the way React adjusts a state to a new prop, so the new page turns from its first frame.
  const [shown, setShown] = useState<{ index: number; turn: 'next' | 'previous' | null; sheets: number }>({
    index,
    turn: null,
    sheets: 0,
  })
  if (shown.index !== index) {
    setShown({
      index,
      turn: index > shown.index ? 'next' : 'previous',
      sheets: Math.min(Math.abs(index - shown.index) - 1, MAX_SHEETS),
    })
  }
  // Once turned, the page drops its turning class: a section turning its own pages (the places' register) mounts new
  // pages inside, which would otherwise turn with this one's direction too.
  useEffect(() => {
    if (shown.turn === null) {
      return
    }
    const timer = setTimeout(
      () => setShown((current) => ({ ...current, turn: null, sheets: 0 })),
      shown.sheets * SHEET_GAP_MS + TURN_MS,
    )
    return () => clearTimeout(timer)
  }, [shown])
  const sheetRef = useRef<HTMLDivElement>(null)
  const swipe = useHorizontalSwipe(
    sheetRef,
    index >= 0,
    (step) => PROFILE_TABS[index + step] !== undefined,
    (step) => void navigate(PROFILE_TABS[index + step].path),
  )

  // Clipped: a page turning in 3D reaches past the screen, which would show scrollbars for a moment.
  return (
    <div className="globe-space min-h-dvh overflow-clip px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))] lg:flex lg:h-dvh lg:items-center lg:justify-center lg:px-16 lg:py-14">
      <div className={cn('relative lg:h-[min(46rem,100%)] lg:w-[min(72rem,100%)] lg:-rotate-1')}>
        {/* The cover, a little bigger than the pages: the booklet's blue edge. */}
        <div
          aria-hidden
          className="absolute -inset-1.5 rounded-xl bg-[#1c2b45] shadow-[0_30px_60px_rgb(0_0_0/0.6)] max-lg:top-[1.875rem]"
        />
        <BackToGlobe className="absolute -top-[2.125rem] left-8 h-[2.125rem] px-4 max-lg:hidden" />
        <Dividers current={index} />
        <div
          ref={sheetRef}
          style={swipe.offset === 0 ? undefined : { transform: `translateX(${swipe.offset}px)` }}
          className={cn(
            'relative text-card-foreground max-lg:overflow-hidden max-lg:rounded-b-xl lg:h-full',
            !swipe.dragging && 'transition-transform duration-300 ease-sheet motion-reduce:transition-none',
          )}
        >
          <div
            key={index}
            style={{ '--turn-delay': `${shown.sheets * SHEET_GAP_MS}ms` } as CSSProperties}
            className={cn(
              'relative lg:h-full',
              shown.turn === 'next' && 'page-turn-next',
              shown.turn === 'previous' && 'page-turn-previous',
            )}
          >
            <Outlet />
            {shown.turn !== null &&
              Array.from({ length: shown.sheets }, (_, sheet) => (
                <span
                  key={sheet}
                  aria-hidden
                  style={{ animationDelay: `${sheet * SHEET_GAP_MS}ms` }}
                  className={cn(
                    'passport-paper pointer-events-none absolute inset-0 shadow-[0_0_12px_rgb(0_0_0/0.2)] max-lg:hidden',
                    // On a computer, over the page that turns: the left one forward, the right one back.
                    shown.turn === 'next' ? 'page-sheet-next lg:right-1/2' : 'page-sheet-previous lg:left-1/2',
                  )}
                />
              ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// The way back to the globe: a tab of the booklet's blue cover, sticking out of its top on a computer, first of the
// dividers on a phone.
function BackToGlobe({ className }: { className: string }) {
  const { t } = useTranslation()
  return (
    <Link
      to="/"
      aria-label={t('profile.backToGlobe')}
      className={cn(
        'tag-title z-10 flex items-center justify-center gap-1.5 rounded-t-lg bg-[#1c2b45] text-[0.8125rem] tracking-wide text-primary-foreground shadow-[0_-2px_6px_rgb(0_0_0/0.3)] hover:bg-[#24375a] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:text-[0.9375rem]',
        className,
      )}
    >
      <ArrowLeft aria-hidden className="size-4" />
      <span aria-hidden className="max-sm:sr-only">
        {t('profile.backToGlobe')}
      </span>
    </Link>
  )
}

// The paper dividers: along the booklet's top on a phone, out of its right edge on a computer, the settings apart at
// the bottom. The one open is the page's own paper, edged in turquoise.
function Dividers({ current }: { current: number }) {
  const { t } = useTranslation()

  return (
    <nav
      aria-label={t('profile.sections')}
      className={cn(
        'relative flex px-1.5 lg:absolute lg:inset-y-0 lg:-right-[2.375rem] lg:w-11 lg:flex-col lg:px-0 lg:pt-12 lg:pb-10',
        // On a phone, stuck at the top while the page scrolls under it: a tab is always one tap away. Over the cover's
        // edges too, on the dark of the background, so that nothing scrolls past beside it.
        'max-lg:sticky max-lg:top-[env(safe-area-inset-top,0px)] max-lg:z-20 max-lg:-mx-1.5 max-lg:bg-background max-lg:px-3',
      )}
    >
      {/* On a phone it stands out in light paper among the kraft dividers, the arrow bigger: the blue of the cover was
          lost on the dark background. */}
      <BackToGlobe className="relative mr-1 h-[2.125rem] shrink-0 bg-field px-3.5 text-card-foreground ring-1 ring-card-foreground/15 hover:bg-card lg:hidden [&>svg]:size-5 [&>svg]:stroke-[2.5]" />
      {PROFILE_TABS.map(({ page, path }, tabIndex) => (
        <NavLink
          key={page}
          to={path}
          end={path === PROFILE_PATH}
          style={{ zIndex: tabIndex === current ? 10 : PROFILE_TABS.length - tabIndex }}
          className={({ isActive }) =>
            cn(
              'tag-title relative -mr-1 flex h-[2.125rem] flex-1 items-center justify-center rounded-t-lg text-xs text-card-foreground shadow-[0_-2px_6px_rgb(0_0_0/0.25)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:text-[0.8125rem]',
              'lg:mr-0 lg:mb-2 lg:h-[5.25rem] lg:w-11 lg:flex-none lg:rounded-t-none lg:rounded-r-lg lg:text-[0.9375rem] lg:shadow-[4px_4px_10px_rgb(0_0_0/0.3)] lg:[writing-mode:vertical-rl]',
              page === 'settings' && 'lg:mt-auto lg:mb-0 lg:h-24',
              isActive
                ? 'passport-paper shadow-[inset_0_-3px_0_var(--selection)] lg:shadow-[inset_-3px_0_0_var(--selection),4px_4px_10px_rgb(0_0_0/0.25)]'
                : cn(DIVIDER_COLORS[page], 'hover:brightness-105'),
            )
          }
        >
          {t(`profile.tabs.${page}`)}
        </NavLink>
      ))}
    </nav>
  )
}
