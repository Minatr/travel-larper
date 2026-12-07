import { AlertTriangle, ArrowRight, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { useAdminData } from '../hooks/useAdminData.ts'
import { totalRequests } from '../lib/apiOutcomes.ts'
import { percent, serviceName } from '../lib/apiUsageText.ts'
import { timeAgo } from '../lib/relativeTime.ts'
import { cn } from '../lib/utils.ts'
import type { AdminFailingService, AdminOverview } from '../models/admin.ts'
import { ADMIN_PATH } from '../models/auth.ts'
import { fetchAdminOverview } from '../services/apiUsage.ts'

const SHEET = 'rounded-xl bg-card px-4 pt-1 pb-4 text-card-foreground shadow-[0_18px_40px_rgb(0_0_0/0.5)] sm:px-5'

/**
 * The landing page of the admin panel: what needs the admin (accounts to approve, services failing often), then the
 * last 24 hours at a glance. Each line leads to its section, where the admin acts.
 */
export function AdminOverviewPage() {
  const { t } = useTranslation()
  const { state } = useAdminData('overview', fetchAdminOverview)

  if (state.kind === 'failed') {
    return (
      <p role="alert" className={cn(SHEET, 'py-10 text-center text-destructive')}>
        {t('admin.overview.loadFailed')}
      </p>
    )
  }
  if (state.kind === 'loading') {
    return <p className={cn(SHEET, 'py-10 text-center text-card-muted-foreground')}>{t('admin.overview.loading')}</p>
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-5">
      <ToDo overview={state.data} />
      <LastDay overview={state.data} />
    </div>
  )
}

function SheetHeading({ title, aside }: { title: string; aside: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b-[1.5px] border-card-foreground/20 pt-3 pb-2">
      <h2 className="tag-title text-xl">{title}</h2>
      <span className="text-xs text-card-muted-foreground">{aside}</span>
    </div>
  )
}

function ToDo({ overview }: { overview: AdminOverview }) {
  const { t, i18n } = useTranslation()
  const { pendingAccounts, oldestPendingSignupAt, failingServices } = overview
  const items = (pendingAccounts > 0 ? 1 : 0) + failingServices.length

  return (
    <section className={SHEET}>
      <SheetHeading title={t('admin.overview.toDo')} aside={t('admin.overview.items', { items })} />
      {items === 0 && (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center">
          <p className="tag-title -rotate-3 rounded-lg border-4 border-double border-current px-4 py-1.5 text-2xl tracking-[0.06em] text-card-muted-foreground opacity-80">
            {t('admin.overview.nothingToDo')}
          </p>
          <p className="text-sm text-card-muted-foreground">{t('admin.overview.allGood')}</p>
        </div>
      )}
      {pendingAccounts > 0 && (
        <ToDoItem
          icon={<UserRound className="size-4.5" />}
          title={t('admin.overview.pendingTitle', { pending: pendingAccounts.toLocaleString(i18n.language) })}
          detail={
            oldestPendingSignupAt &&
            t('admin.overview.oldestPending', {
              when: timeAgo(new Date(oldestPendingSignupAt), new Date(), i18n.language),
            })
          }
          link={{ to: `${ADMIN_PATH}/accounts?status=pending`, label: t('admin.overview.openPending') }}
        />
      )}
      {failingServices.map((failing) => (
        <FailingServiceItem key={failing.service} failing={failing} />
      ))}
    </section>
  )
}

function FailingServiceItem({ failing }: { failing: AdminFailingService }) {
  const { t, i18n } = useTranslation()
  const last = failing.lastError

  return (
    <ToDoItem
      icon={<AlertTriangle className="size-4.5 text-destructive" />}
      title={t('admin.overview.failingTitle', { name: serviceName(t, failing.service), failures: failing.failures })}
      detail={
        last &&
        t('admin.api.detail.lastFailure', {
          when: timeAgo(new Date(last.at), new Date(), i18n.language),
          kind: t(`admin.api.errorKinds.${last.kind}.label`) + (last.httpStatus ? ` (HTTP ${last.httpStatus})` : ''),
        })
      }
      link={{ to: `${ADMIN_PATH}/api/${encodeURIComponent(failing.service)}`, label: t('admin.overview.seeService') }}
    />
  )
}

function ToDoItem({
  icon,
  title,
  detail,
  link,
}: {
  icon: ReactNode
  title: string
  detail: string | undefined
  link: { to: string; label: string }
}) {
  return (
    <div className="border-b border-card-foreground/12 py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-card-foreground/8">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          {detail && <p className="text-sm text-card-muted-foreground">{detail}</p>}
        </div>
        <Link
          to={link.to}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-1 text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {link.label}
          <ArrowRight aria-hidden className="size-4 text-ink" />
        </Link>
      </div>
    </div>
  )
}

function LastDay({ overview }: { overview: AdminOverview }) {
  const { t, i18n } = useTranslation()
  const { signups, requests } = overview.lastDay
  const total = totalRequests(requests)

  return (
    <section className={cn(SHEET, '@container')}>
      <SheetHeading title={t('admin.overview.lastDay')} aside={t('admin.overview.sliding')} />
      <FigureGroup
        title={t('admin.overview.accountsGroup')}
        figures={[[signups.toLocaleString(i18n.language), t('admin.overview.signups')]]}
      />
      <FigureGroup
        title={t('admin.overview.servicesGroup')}
        figures={[
          [total.toLocaleString(i18n.language), t('admin.overview.requests')],
          [`${percent(requests.cacheHit, total)} %`, t('admin.overview.fromCache')],
          [requests.failed.toLocaleString(i18n.language), t('admin.overview.failures')],
        ]}
      />
    </section>
  )
}

/** Figures about one subject under its printed name, so that accounts and services are not read as linked. */
function FigureGroup({ title, figures }: { title: string; figures: [string, string][] }) {
  return (
    <div className="border-b border-card-foreground/12 pt-3 pb-1 last:border-b-0 last:pb-0">
      <h3 className="text-[0.625rem] font-semibold tracking-[0.18em] text-ink uppercase">{title}</h3>
      <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-5 @sm:grid-cols-3">
        {figures.map(([value, label]) => (
          // The figure above its name, the name first for screen readers.
          <div key={label} className="flex flex-col-reverse justify-end py-2.5">
            <dt className="mt-1 text-sm text-card-muted-foreground">{label}</dt>
            <dd className="font-display text-[2.375rem] leading-none font-extrabold [font-stretch:75%]">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
