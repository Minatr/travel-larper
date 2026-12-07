import { type ReactNode, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'

import { useKeyPress } from '../hooks/useKeyPress.ts'
import { countryPath, readAuthLinkState } from '../lib/authLinkState.ts'
import { cn } from '../lib/utils.ts'

/** Props of {@link TagOverlay}. */
type TagOverlayProps = {
  /** Small label printed in ink above the title ("Boarding"). */
  printed: string
  title: string
  children: ReactNode
}

/**
 * A luggage tag over the dimmed globe, or over the country page it was opened from, centered on a computer, near the
 * top on a phone. Opened from a button (account, sign-in invite), it comes out of a slot like a boarding pass from a
 * kiosk; from another tag, it turns round. Escape, the cross or a click beside the tag close it: back to the page
 * before, or, when the page was opened from its URL, to the country page behind it, else to the globe.
 */
export function TagOverlay({ printed: printedLabel, title, children }: TagOverlayProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const titleId = useId()
  const linkState = readAuthLinkState(location.state)
  const printed = linkState.print === true
  const turned = linkState.turn === true

  function close() {
    if (canGoBack(location.key)) {
      void navigate(-1)
      return
    }
    void navigate(linkState.over === undefined ? '/' : countryPath(linkState.over))
  }
  useKeyPress('Escape', close)

  return (
    <div className="absolute inset-0 overflow-y-auto">
      {/* The dimmed page: a click there closes, like the cross (which keyboards and screen readers use instead). */}
      <div aria-hidden onClick={close} className="fixed inset-0 bg-background/70" />
      <div className="pointer-events-none relative flex min-h-full items-start justify-center px-3 pt-20 pb-6 sm:items-center sm:pt-6">
        <section
          aria-labelledby={titleId}
          className={cn('pointer-events-auto relative w-full max-w-[340px]', printed && 'tag-printing')}
        >
          <span aria-hidden className="tag-slot" />
          {/*
            Two layers: the outer one hides the tag above the slot, the inner one moves (a clip would move with it).
          */}
          <div className="tag-feed">
            <div className="tag-print drop-shadow-2xl">
              <div
                className={cn(
                  'tag-shape-left relative border-r-[6px] border-ink bg-card pt-5.5 pr-5.5 pb-5 pl-11.5 text-card-foreground',
                  turned && 'tag-turn',
                )}
              >
                <span
                  aria-hidden
                  className="absolute top-7 left-4 size-3.5 rounded-full bg-background ring-[3px] ring-ink"
                />
                <button
                  type="button"
                  onClick={close}
                  aria-label={t('auth.close')}
                  className="absolute top-1 right-1 flex size-11 items-center justify-center text-xl text-card-muted-foreground hover:text-card-foreground"
                >
                  ×
                </button>
                <p className="text-[0.625rem] font-semibold tracking-[0.18em] text-ink uppercase">{printedLabel}</p>
                <h1 id={titleId} className="tag-title mt-1 mb-3.5 text-[2rem] leading-[0.92] text-balance">
                  {title}
                </h1>
                {children}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

/**
 * Whether a page of the app comes before this one in the tab. React Router keeps the page's position in the browser's
 * history state: 0 for the first page of the visit, unchanged when a page replaces another (login → sign-up, or a
 * redirect to the login page), unlike the location's key. A memory router (the tests) has no such state: its key,
 * `default` on the first page, is all there is.
 */
function canGoBack(locationKey: string): boolean {
  const index = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof index === 'number' ? index > 0 : locationKey !== 'default'
}
