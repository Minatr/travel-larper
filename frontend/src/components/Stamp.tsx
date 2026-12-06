import type { ReactNode } from 'react'

import { cn } from '../lib/utils.ts'

/** Props of {@link Stamp}. */
type StampProps = {
  /** `ink` for a state that will pass (pending), `destructive` for a refusal. */
  tone: 'ink' | 'destructive'
  children: ReactNode
}

/** A rubber stamp on a tag, slightly askew: the state of an account at a glance. */
export function Stamp({ tone, children }: StampProps) {
  return (
    <span
      className={cn(
        'tag-title inline-block -rotate-6 rounded-lg border-[3px] px-2.5 py-1 text-xl tracking-wide',
        tone === 'ink' ? 'border-ink text-ink' : 'border-destructive text-destructive',
      )}
    >
      {children}
    </span>
  )
}
