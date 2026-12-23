import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { LedgerStamp } from '../components/LedgerStamp.tsx'
import { PeriodTabs } from '../components/PeriodTabs.tsx'
import { StorageGauge } from '../components/StorageGauge.tsx'
import { OutcomeSwatch, UsageBars, UsageDonut } from '../components/UsageCharts.tsx'
import { useAdminData } from '../hooks/useAdminData.ts'
import { useApiPeriod } from '../hooks/useApiPeriod.ts'
import { OUTCOMES } from '../lib/apiOutcomes.ts'
import { axisLabels, serviceName, serviceUse, sliceRange } from '../lib/apiUsageText.ts'
import { cn } from '../lib/utils.ts'
import type { ApiServiceUsage, ApiUsagePeriod } from '../models/admin.ts'
import { fetchApiUsage } from '../services/apiUsage.ts'

/**
 * The external services section of the admin panel: one card per service, the whole card leading to its detail. A
 * lone service gets the whole width, with its curve, so that the page does not look empty.
 */
export function AdminApiPage() {
  const { t } = useTranslation()
  const [period, setPeriod] = useApiPeriod()
  const { state, updating } = useAdminData(period, (signal) => fetchApiUsage(period, signal))

  return (
    <div>
      <PeriodTabs period={period} onSelect={setPeriod} className="pl-2 sm:pl-4.5" />
      {state.kind === 'loading' && <SheetMessage>{t('admin.api.loading')}</SheetMessage>}
      {state.kind === 'failed' && <SheetMessage alert>{t('admin.api.loadFailed')}</SheetMessage>}
      {state.kind === 'ready' && (
        <div
          aria-busy={updating}
          className={cn(
            'grid gap-4 transition-opacity sm:grid-cols-[repeat(auto-fit,minmax(24rem,1fr))] sm:gap-5',
            updating && 'pointer-events-none opacity-50',
          )}
        >
          {state.data.services.map((usage) => (
            <ServiceCard key={usage.service} usage={usage} period={period} alone={state.data.services.length === 1} />
          ))}
        </div>
      )}
    </div>
  )
}

function SheetMessage({ alert = false, children }: { alert?: boolean; children: string }) {
  return (
    <p
      role={alert ? 'alert' : undefined}
      className={cn(
        'rounded-xl bg-card px-5 py-10 text-center shadow-[0_18px_40px_rgb(0_0_0/0.5)]',
        alert ? 'text-destructive' : 'text-card-muted-foreground',
      )}
    >
      {children}
    </p>
  )
}

function ServiceCard({ usage, period, alone }: { usage: ApiServiceUsage; period: ApiUsagePeriod; alone: boolean }) {
  const { t, i18n } = useTranslation()
  const name = serviceName(t, usage.service)
  const query = period === '24h' ? '' : `?period=${period}`

  return (
    <Link
      to={`${encodeURIComponent(usage.service)}${query}`}
      aria-label={t('admin.api.openService', { name })}
      className="group block rounded-xl bg-card px-4 pt-1.5 pb-3.5 text-card-foreground shadow-[0_18px_40px_rgb(0_0_0/0.5)] transition duration-200 ease-out hover:-translate-y-1 hover:shadow-[0_28px_56px_rgb(0_0_0/0.65)] hover:ring-[3px] hover:ring-selection focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:px-5"
    >
      <div className="flex items-start justify-between gap-3 border-b-[1.5px] border-card-foreground/20 pt-3 pb-2">
        <div className="min-w-0">
          <h2 className="tag-title text-[1.375rem] leading-none">{name}</h2>
          <p className="mt-1 text-sm text-card-muted-foreground">{serviceUse(t, usage.service)}</p>
        </div>
        {usage.totals.failed > 0 ? (
          <LedgerStamp className="text-destructive">
            {t('admin.api.failedStamp', { failures: usage.totals.failed })}
          </LedgerStamp>
        ) : (
          <LedgerStamp className="text-card-foreground">{t('admin.api.okStamp')}</LedgerStamp>
        )}
      </div>
      <div
        className={cn(
          'grid items-center gap-x-5 gap-y-3 py-3.5 sm:grid-cols-[8.25rem_minmax(0,1fr)]',
          alone && 'lg:grid-cols-[8.25rem_minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-x-8',
        )}
      >
        <UsageDonut counts={usage.totals} className="justify-self-center" />
        <div>
          <ul>
            {OUTCOMES.map((outcome) => (
              <li key={outcome} className="flex min-h-6.5 items-center gap-2 text-sm">
                <OutcomeSwatch outcome={outcome} />
                <span className="flex-1">{t(`admin.api.outcomes.${outcome}.label`)}</span>
                <b className="tabular-nums">{usage.totals[outcome].toLocaleString(i18n.language)}</b>
              </li>
            ))}
          </ul>
          {usage.storageBytes === undefined || usage.storageLimitBytes === undefined ? (
            <p className="mt-2 border-t border-card-foreground/8 pt-2.5 text-sm text-card-muted-foreground">
              {t('admin.api.noQuota', { times: usage.totals.rateLimited })}
            </p>
          ) : (
            <StorageGauge
              used={usage.storageBytes}
              limit={usage.storageLimitBytes}
              className="mt-2 border-t border-card-foreground/8 pt-2.5"
            />
          )}
        </div>
        {alone && (
          <div className="sm:col-span-2 lg:col-span-1">
            <UsageBars
              slices={usage.slices}
              height={150}
              labels={axisLabels(t, period, new Date(), i18n.language)}
              sliceLabel={(index) => sliceRange(period, index, usage.slices.length, new Date(), i18n.language)}
            />
          </div>
        )}
      </div>
      <p className="flex items-center justify-between text-sm font-semibold">
        <span className="underline-offset-4 group-hover:underline">{t('admin.api.seeDetail')}</span>
        <ArrowRight
          aria-hidden
          className="size-4 text-ink transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
        />
      </p>
    </Link>
  )
}
