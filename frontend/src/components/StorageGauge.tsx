import { useTranslation } from 'react-i18next'

import { formatBytes, percent, storageLevel } from '../lib/apiUsageText.ts'
import { cn } from '../lib/utils.ts'

/**
 * The space the stored files take against the space allowed: the figures, a bar filling up, and a warning past 80 %
 * of the limit, then once it is reached (new files refused).
 */
export function StorageGauge({ used, limit, className }: { used: number; limit: number; className?: string }) {
  const { t, i18n } = useTranslation()
  const level = storageLevel(used, limit)
  const share = Math.min(1, used / limit)

  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{t('admin.api.storage.label')}</span>
        <span>
          <b className="tabular-nums">{formatBytes(used, i18n.language)}</b>
          <span className="text-card-muted-foreground">
            {' '}
            {t('admin.api.storage.of', { total: formatBytes(limit, i18n.language), share: percent(used, limit) })}
          </span>
        </span>
      </div>
      <div
        role="meter"
        aria-label={t('admin.api.storage.label')}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        aria-valuetext={t('admin.api.storage.value', {
          used: formatBytes(used, i18n.language),
          total: formatBytes(limit, i18n.language),
        })}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-card-foreground/10"
      >
        <div
          style={{ width: `${share * 100}%` }}
          className={cn('h-full rounded-full', level === 'ok' ? 'bg-card-foreground' : 'bg-destructive')}
        />
      </div>
      {level !== 'ok' && (
        <p role="status" className="mt-1.5 text-sm font-semibold text-destructive">
          {level === 'full' ? t('admin.api.storage.full') : t('admin.api.storage.nearlyFull')}
        </p>
      )}
    </div>
  )
}
