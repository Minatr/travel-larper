import { ACCOUNT_STATUS_LOOK } from '../lib/accountStatus.ts'
import { cn } from '../lib/utils.ts'
import type { InactiveAccountStatus } from '../models/auth.ts'

/**
 * The status of an account that is not active, as a paper badge in the corner of its photo or initial: seen without
 * opening anything. Decoration: the label of the button around it says the status.
 */
export function AccountStatusMark({ status, className }: { status: InactiveAccountStatus; className?: string }) {
  const { icon: Icon, tone } = ACCOUNT_STATUS_LOOK[status]
  return (
    <span
      aria-hidden
      className={cn(
        'absolute flex size-5.5 items-center justify-center rounded-full bg-card shadow-md ring-2 ring-primary',
        className,
      )}
    >
      <Icon className={cn('size-3.5', tone === 'ink' ? 'text-ink' : 'text-destructive')} strokeWidth={2.5} />
    </span>
  )
}
