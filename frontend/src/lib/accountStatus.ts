import { Ban, CircleX, Hourglass, type LucideIcon } from 'lucide-react'

import type { InactiveAccountStatus } from '../models/auth.ts'

/** How an account that is not active looks: its icon (account button, menu) and the tone of its stamp. */
export type AccountStatusLook = { icon: LucideIcon; tone: 'ink' | 'destructive' }

/** Pending will pass, so it keeps the ink; a refusal or a suspension is red. */
export const ACCOUNT_STATUS_LOOK: Record<InactiveAccountStatus, AccountStatusLook> = {
  pending: { icon: Hourglass, tone: 'ink' },
  refused: { icon: CircleX, tone: 'destructive' },
  suspended: { icon: Ban, tone: 'destructive' },
}
