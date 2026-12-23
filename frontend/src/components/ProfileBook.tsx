import type { ReactNode } from 'react'
import { useLocation } from 'react-router'

import { profileTabIndex } from '../lib/profileSections.ts'
import { cn } from '../lib/utils.ts'

/**
 * The two pages a section of the profile opens on (ProfilePage): side by side on a computer, numbered like a real
 * booklet from the tab open. On a phone they make a single page, their content one after the other.
 */
export function BookSpread({ left, right }: { left: ReactNode; right: ReactNode }) {
  const { pathname } = useLocation()
  // The overview opens on pages 2 and 3: the first one is the cover's back.
  const firstPage = 2 + 2 * Math.max(profileTabIndex(pathname), 0)

  return (
    <div className="grid min-h-[calc(100dvh-9rem)] grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] lg:h-full lg:min-h-0 lg:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <BookPage side="left" number={firstPage}>
        {left}
      </BookPage>
      <BookPage side="right" number={firstPage + 1}>
        {right}
      </BookPage>
    </div>
  )
}

function BookPage({ side, number, children }: { side: 'left' | 'right'; number: number; children: ReactNode }) {
  return (
    <section
      className={cn(
        'passport-paper relative flex min-h-0 flex-col px-4 sm:px-6 lg:overflow-y-auto lg:px-8 lg:pt-7 lg:pb-9',
        side === 'left'
          ? 'book-left pt-5 pb-3 lg:rounded-l-[10px] lg:shadow-[inset_-18px_0_22px_-16px_rgb(0_0_0/0.35)]'
          : 'book-right pt-3 pb-6 lg:rounded-r-[10px] lg:shadow-[inset_18px_0_22px_-16px_rgb(0_0_0/0.35)]',
      )}
    >
      {children}
      <span
        aria-hidden
        className={cn(
          'tag-title absolute bottom-3 text-xs text-card-muted-foreground max-lg:hidden',
          side === 'left' ? 'left-4 sm:left-6 lg:left-8' : 'right-4 sm:right-6 lg:right-8',
        )}
      >
        {number}
      </span>
    </section>
  )
}

/** The printed heading of a page: its title in ink, a short note on the right, a thin ink rule under them. */
export function PageHeader({ title, aside, as: Heading = 'h2' }: { title: string; aside?: string; as?: 'h1' | 'h2' }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-3 border-b border-ink/35 pb-2">
      <Heading className="tag-title text-[0.9375rem] tracking-wide text-ink">{title}</Heading>
      {aside !== undefined && <span className="tag-title text-[0.8125rem] text-card-muted-foreground">{aside}</span>}
    </div>
  )
}
