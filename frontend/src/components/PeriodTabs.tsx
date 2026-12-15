import { useTranslation } from 'react-i18next'

import { cn } from '../lib/utils.ts'
import type { ApiUsagePeriod } from '../models/admin.ts'

const PERIODS: ApiUsagePeriod[] = ['24h', '30d']

/** Paper folder tabs choosing the period of the API usage, like the status tabs of the accounts. */
export function PeriodTabs({
  period,
  onSelect,
  className,
}: {
  period: ApiUsagePeriod
  onSelect: (period: ApiUsagePeriod) => void
  className?: string
}) {
  const { t } = useTranslation()

  return (
    <div role="tablist" aria-label={t('admin.api.periodsLabel')} className={cn('flex items-end gap-1', className)}>
      {PERIODS.map((value) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={period === value}
          onClick={() => onSelect(value)}
          className={cn(
            'flex min-h-11 shrink-0 items-center rounded-t-[10px] px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
            period === value
              ? 'bg-card text-card-foreground'
              : 'bg-card/70 text-card-muted-foreground hover:bg-card/85',
          )}
        >
          {t(`admin.api.periods.${value}`)}
        </button>
      ))}
    </div>
  )
}
