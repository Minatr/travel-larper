import type { ReactNode } from 'react'

import { cn } from '../lib/utils.ts'

/** A small rubber stamp in a row of the admin panel: a status in capitals, askew. `className` gives its color. */
export function LedgerStamp({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        'tag-title inline-block -rotate-3 rounded-[5px] border-2 border-current px-1.5 text-[0.6875rem] leading-snug tracking-[0.06em] whitespace-nowrap',
        className,
      )}
    >
      {children}
    </span>
  )
}
