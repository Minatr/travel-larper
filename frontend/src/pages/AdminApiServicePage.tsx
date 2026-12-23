import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { PeriodTabs } from '../components/PeriodTabs.tsx'
import { StorageGauge } from '../components/StorageGauge.tsx'
import { OutcomeSwatch, UsageBars } from '../components/UsageCharts.tsx'
import { useAdminData } from '../hooks/useAdminData.ts'
import { useApiPeriod } from '../hooks/useApiPeriod.ts'
import { OUTCOMES, totalRequests } from '../lib/apiOutcomes.ts'
import { axisLabels, sliceRange, percent, serviceName, serviceUse } from '../lib/apiUsageText.ts'
import { timeAgo } from '../lib/relativeTime.ts'
import { cn } from '../lib/utils.ts'
import { type ApiServiceUsageDetail, isKnownApiService } from '../models/admin.ts'
import { ADMIN_PATH } from '../models/auth.ts'
import { fetchApiServiceUsage } from '../services/apiUsage.ts'

const SHEET = 'rounded-xl bg-card px-4 pt-1 pb-3 text-card-foreground shadow-[0_18px_40px_rgb(0_0_0/0.5)] sm:px-5'

/**
 * The detail of an external service: what it is for and its limit, its requests over the period, then what became
 * of them, its failures, and how fast it answers. On a computer it all fits the screen, without scrolling.
 */
export function AdminApiServicePage() {
  const { t } = useTranslation()
  const { service = '' } = useParams()
  const [period, setPeriod] = useApiPeriod()
  const { state, updating } = useAdminData(`${service}|${period}`, (signal) =>
    fetchApiServiceUsage(service, period, signal),
  )
  const back = `${ADMIN_PATH}/api${period === '24h' ? '' : `?period=${period}`}`

  return (
    <div>
      <div className="-mt-2 mb-1 flex flex-col gap-0.5 sm:flex-row sm:items-end sm:justify-between">
        <Link
          to={back}
          className="inline-flex min-h-11 items-center gap-2 self-start px-1.5 text-[0.9375rem] font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ChevronLeft aria-hidden className="size-4.5" />
          {t('admin.api.detail.back')}
        </Link>
        <PeriodTabs period={period} onSelect={setPeriod} />
      </div>
      {state.kind === 'loading' && <p className={cn(SHEET, 'py-10 text-center')}>{t('admin.api.loading')}</p>}
      {state.kind === 'failed' && (
        <p role="alert" className={cn(SHEET, 'py-10 text-center text-destructive')}>
          {state.code === 'not_found' ? t('admin.api.detail.unknown') : t('admin.api.loadFailed')}
        </p>
      )}
      {state.kind === 'ready' && (
        <div aria-busy={updating} className={cn('transition-opacity', updating && 'pointer-events-none opacity-50')}>
          <Detail detail={state.data} />
        </div>
      )}
    </div>
  )
}

function Detail({ detail }: { detail: ApiServiceUsageDetail }) {
  const { t, i18n } = useTranslation()
  const service = detail.service

  return (
    <>
      <section className={SHEET}>
        <div className="flex flex-col gap-3 border-b-[1.5px] border-card-foreground/20 pt-3 pb-2.5 sm:flex-row sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <Printed>{serviceUse(t, service)}</Printed>
            <h2 className="tag-title text-[1.625rem] leading-none sm:text-[1.75rem]">{serviceName(t, service)}</h2>
            {isKnownApiService(service) && (
              <p className="mt-1 max-w-[52ch] text-sm text-card-muted-foreground">
                {t(`admin.api.services.${service}.use`)}
              </p>
            )}
            {/* Under the description, beside the limit: the page stays on one screen. */}
            {detail.storageBytes !== undefined && detail.storageLimitBytes !== undefined && (
              <StorageGauge used={detail.storageBytes} limit={detail.storageLimitBytes} className="mt-3 max-w-[52ch]" />
            )}
          </div>
          {isKnownApiService(service) && (
            <div className="text-sm text-card-muted-foreground sm:max-w-xs">
              <Printed>{t('admin.api.detail.limit')}</Printed>
              {t(`admin.api.services.${service}.policy`)}
            </div>
          )}
        </div>
        <div className="pt-3 pb-1">
          <UsageBars
            slices={detail.slices}
            height={150}
            labels={axisLabels(t, detail.period, new Date(), i18n.language)}
            sliceLabel={(index) => sliceRange(detail.period, index, detail.slices.length, new Date(), i18n.language)}
          />
        </div>
      </section>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
        <Outcomes detail={detail} />
        <Failures detail={detail} />
        <Speed detail={detail} />
      </div>
    </>
  )
}

function Printed({ children }: { children: ReactNode }) {
  return <p className="mb-1 text-[0.625rem] font-semibold tracking-[0.18em] text-ink uppercase">{children}</p>
}

function SheetHeading({ title, aside }: { title: string; aside: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b-[1.5px] border-card-foreground/20 pt-2.5 pb-1.5">
      <h3 className="tag-title text-lg">{title}</h3>
      <span className="text-right text-xs text-card-muted-foreground">{aside}</span>
    </div>
  )
}

function Outcomes({ detail }: { detail: ApiServiceUsageDetail }) {
  const { t, i18n } = useTranslation()
  const total = totalRequests(detail.totals)

  return (
    <section className={SHEET}>
      <SheetHeading
        title={t('admin.api.detail.happened')}
        aside={t('admin.api.detail.total', { total: total.toLocaleString(i18n.language) })}
      />
      <ul>
        {OUTCOMES.map((outcome) => (
          <li
            key={outcome}
            className="grid grid-cols-[0.75rem_minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 border-b border-card-foreground/8 py-2 last:border-b-0"
          >
            <OutcomeSwatch outcome={outcome} className="mt-1" />
            <b className="text-[0.9375rem]">{t(`admin.api.outcomes.${outcome}.label`)}</b>
            <span className="text-right font-bold tabular-nums">
              {detail.totals[outcome].toLocaleString(i18n.language)} · {percent(detail.totals[outcome], total)} %
            </span>
            <small className="col-start-2 col-end-4 text-xs leading-snug text-card-muted-foreground">
              {t(`admin.api.outcomes.${outcome}.hint`)}
            </small>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Failures({ detail }: { detail: ApiServiceUsageDetail }) {
  const { t, i18n } = useTranslation()
  const last = detail.lastError
  const lastText = last
    ? t('admin.api.detail.lastFailure', {
        when: timeAgo(new Date(last.at), new Date(), i18n.language),
        kind: t(`admin.api.errorKinds.${last.kind}.label`) + (last.httpStatus ? ` (HTTP ${last.httpStatus})` : ''),
      })
    : t('admin.api.detail.noFailure')

  return (
    <section className={SHEET}>
      <SheetHeading title={t('admin.api.detail.failures')} aside={lastText} />
      {detail.errorKinds.length === 0 ? (
        <div className="py-8 text-center text-card-muted-foreground">
          <p className="font-semibold text-card-foreground">{t('admin.api.detail.noFailureTitle')}</p>
          <p className="text-sm">{t('admin.api.detail.noFailureHint')}</p>
        </div>
      ) : (
        <ul>
          {detail.errorKinds.map(({ kind, calls }) => (
            <li
              key={kind}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 border-b border-card-foreground/8 py-2 last:border-b-0"
            >
              <b className="text-[0.9375rem]">{t(`admin.api.errorKinds.${kind}.label`)}</b>
              <span className="font-bold tabular-nums">{calls.toLocaleString(i18n.language)}</span>
              <small className="col-span-2 text-xs leading-snug text-card-muted-foreground">
                {t(`admin.api.errorKinds.${kind}.hint`)}
              </small>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Speed({ detail }: { detail: ApiServiceUsageDetail }) {
  const { t, i18n } = useTranslation()
  const total = totalRequests(detail.totals)
  const format = (ms: number | undefined) => (ms === undefined ? '—' : `${ms.toLocaleString(i18n.language)} ms`)
  const timeHint = (hint: string) => (detail.medianMs === undefined ? t('admin.api.detail.noTime') : hint)

  return (
    <section className={SHEET}>
      <SheetHeading title={t('admin.api.detail.speed')} aside={t('admin.api.detail.realCallsOnly')} />
      <dl>
        <Fact label={t('admin.api.detail.median')} value={format(detail.medianMs)}>
          {timeHint(t('admin.api.detail.medianHint'))}
        </Fact>
        <Fact label={t('admin.api.detail.slow')} value={format(detail.slowMs)}>
          {timeHint(t('admin.api.detail.slowHint'))}
        </Fact>
        <Fact label={t('admin.api.detail.visitors')} value={`${percent(detail.visitorRequests, total)} %`}>
          {t('admin.api.detail.visitorsHint')}
        </Fact>
      </dl>
    </section>
  )
}

function Fact({ label, value, children }: { label: string; value: string; children: string }) {
  return (
    <div className="border-b border-card-foreground/8 py-2 last:border-b-0">
      <dt className="text-xs text-card-muted-foreground">{label}</dt>
      <dd className="mt-0.5">
        <span className="font-display text-2xl leading-tight font-extrabold [font-stretch:75%]">{value}</span>
        <small className="ml-1.5 text-xs text-card-muted-foreground">{children}</small>
      </dd>
    </div>
  )
}
