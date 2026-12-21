import { initialOf } from '../lib/passport.ts'
import { cn } from '../lib/utils.ts'

/**
 * The passport photo: the initial of the name, printed on a darker paper, until the profile photo. Decorative: the
 * name is always written next to it.
 */
export function PassportPhoto({ displayName, className }: { displayName: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'tag-title flex shrink-0 items-center justify-center rounded-md bg-card-muted-foreground text-card',
        className,
      )}
    >
      {initialOf(displayName)}
    </span>
  )
}
