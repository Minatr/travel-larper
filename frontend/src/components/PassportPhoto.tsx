import { initialOf } from '../lib/passport.ts'
import { cn } from '../lib/utils.ts'

/**
 * The passport photo: the profile photo, or the initial of the name printed on a darker paper without one.
 * Decorative: the name is always written next to it.
 */
export function PassportPhoto({
  displayName,
  photoUrl,
  className,
}: {
  displayName: string
  photoUrl?: string
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'tag-title flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-card-muted-foreground text-card',
        className,
      )}
    >
      {photoUrl === undefined ? (
        initialOf(displayName)
      ) : (
        <img src={photoUrl} alt="" className="size-full object-cover" />
      )}
    </span>
  )
}
