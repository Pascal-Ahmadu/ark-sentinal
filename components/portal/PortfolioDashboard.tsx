import Link from 'next/link';
import { BanknotesIcon, BellAlertIcon, BuildingLibraryIcon, BuildingOffice2Icon, CreditCardIcon, ScaleIcon } from '@heroicons/react/24/outline';
import type { Alert, Company, Insight } from '@/lib/domain/types';
import { portfolioBriefingAction } from '@/app/(portal)/officer/intelligence-actions';
import { InsightPanel } from './InsightPanel';
import type { PortfolioSummary } from '@/lib/app/contract';
import { Badge, toneFor } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { KpiCard } from '@/components/ui/kpi-card';
import type { DailyPoint } from '@/lib/domain/ledger';
import { KPI_GRID } from './layout';
import { queryString } from '@/lib/utils/search-params';
import { Container } from '@/components/ui/container';
import { DateRangeButton } from '@/components/ui/date-range';
import { EmptyState } from '@/components/ui/empty-state';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table';
import { formatDate, formatDateTime, RULE_LABEL, titleCase } from '@/lib/utils/format';
import { formatNaira, formatNairaCompact } from '@/lib/utils/money';
import type { PortalPaths } from '@/lib/server/portal';
import { CashFlowChart } from './CashFlowChart';
import { PageHeader } from './PageHeader';
import { RecentTransactions } from './TransactionsTable';

export function periodLabel(period: { from?: string; to?: string }): string {
  if (period.from && period.to) return `${formatDate(period.from)} to ${formatDate(period.to)}`;
  if (period.from) return `from ${formatDate(period.from)}`;
  if (period.to) return `to ${formatDate(period.to)}`;
  return 'all posted activity';
}

/** Change of one measure between the last seven days of activity and the seven before, or null when there is no prior window. */
function weekOverWeek(series: DailyPoint[], pick: (p: DailyPoint) => number): number | null {
  if (series.length < 8) return null;
  const last = series.slice(-7).reduce((n, p) => n + pick(p), 0);
  const prior = series.slice(-14, -7).reduce((n, p) => n + pick(p), 0);
  if (prior === 0) return null;
  return (last - prior) / Math.abs(prior);
}

/**
 * The four KPI cards every dashboard opens with, in the component library's
 * KpiCard: icon, label, value and a week-over-week trend. Balances are the
 * current estimate regardless of the period.
 */
export function FlowStats({ summary, period, paths, companyId }: { summary: Pick<PortfolioSummary, 'flows' | 'estimatedBalanceKobo' | 'series'>; period: { from?: string; to?: string }; paths: PortalPaths; companyId?: string }) {
  const f = summary.flows;
  const s = summary.series;
  const register = (extra: Record<string, string | undefined>) => `${paths.transactions}${queryString({ companyId, from: period.from, to: period.to, ...extra })}`;
  const balanceChange = s.length >= 8 ? (s.at(-8)!.closingBalanceKobo === 0 ? null : (s.at(-1)!.closingBalanceKobo - s.at(-8)!.closingBalanceKobo) / Math.abs(s.at(-8)!.closingBalanceKobo)) : null;
  return (
    <div className={KPI_GRID}>
      <KpiCard icon={BanknotesIcon} label="Total inflows" value={formatNairaCompact(f.inflowsKobo)} change={weekOverWeek(s, (p) => p.inflowsKobo)} changeLabel="vs prior week" href={register({ direction: 'credit' })} hrefLabel="Open credits in the register" />
      <KpiCard icon={CreditCardIcon} label="Total outflows" value={formatNairaCompact(f.outflowsKobo)} change={weekOverWeek(s, (p) => p.outflowsKobo)} changeLabel="vs prior week" href={register({ direction: 'debit' })} hrefLabel="Open debits in the register" />
      <KpiCard icon={ScaleIcon} label="Net cash flow" value={`${f.netKobo < 0 ? '−' : ''}${formatNairaCompact(Math.abs(f.netKobo))}`} change={weekOverWeek(s, (p) => p.netKobo)} changeLabel="vs prior week" href={register({})} hrefLabel="Open the register" />
      <KpiCard icon={BuildingLibraryIcon} label="Estimated balance" tag="Estimated" value={formatNairaCompact(summary.estimatedBalanceKobo)} change={balanceChange} changeLabel="vs a week ago" href={companyId ? paths.company(companyId) : paths.companies} hrefLabel="Open companies" />
    </div>
  );
}

export function OpenAlertsList({ alerts, companies, paths, limit = 8 }: { alerts: Alert[]; companies: Map<string, string>; paths: PortalPaths; limit?: number }) {
  const shown = alerts.slice(0, limit);
  if (shown.length === 0) return <EmptyState icon={BellAlertIcon} title="No open alerts" description="The rules engine raises an alert here when a threshold is breached." />;
  return (
    <ul className="divide-y divide-[#DCDCDC]">
      {shown.map((a) => (
        <li key={a.id} className="flex flex-col gap-1 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={paths.alert(a.id)} className="font-medium text-neutral-900 hover:underline">
              {RULE_LABEL[a.rule]}
            </Link>
            <Badge tone={toneFor.severity[a.severity]}>{titleCase(a.severity)}</Badge>
            <Badge tone={toneFor.alertStatus[a.status]}>{titleCase(a.status)}</Badge>
            <span className="text-sm text-neutral-500">{companies.get(a.companyId) ?? a.companyId}</span>
          </div>
          <p className="text-sm text-neutral-700">{a.message}</p>
          <p className="text-xs text-neutral-500">Raised {formatDateTime(a.createdAt)}</p>
        </li>
      ))}
    </ul>
  );
}

export function PortfolioDashboard({ summary, period, paths, greeting, companiesById, briefing, aiConfigured }: { summary: PortfolioSummary; period: { from?: string; to?: string }; paths: PortalPaths; greeting: string; companiesById: Map<string, Company>; briefing: { insight: Insight | null; stale: boolean }; aiConfigured: boolean }) {
  const names = new Map([...companiesById].map(([id, c]) => [id, c.name]));
  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: paths.homeLabel }]}
        title={greeting}
        description={`${summary.companies.length} portfolio compan${summary.companies.length === 1 ? 'y' : 'ies'} · ${summary.transactionCount.toLocaleString()} posted transactions · ${summary.openAlerts} open alert${summary.openAlerts === 1 ? '' : 's'}`}
        actions={<DateRangeButton action={paths.home} from={period.from ?? ''} to={period.to ?? ''} placeholder="All dates" />}
      />
      <Container>
        <FlowStats summary={summary} period={period} paths={paths} />
      </Container>
      <Container>
        <Card>
          <CardHeader title="Portfolio briefing" description={aiConfigured ? 'Companies ranked by risk with the reasons, emerging risks and this week’s priorities. Every observation cites its evidence and passes the citation guard.' : 'No model is configured on this deployment; the briefing is a rule-based narrative built from the same figures.'} />
          <CardBody>
            <InsightPanel insight={briefing.insight} stale={briefing.stale} refBase={`${paths.transactions}?q=`} action={paths.role !== 'company' ? { run: portfolioBriefingAction, fields: { from: period.from ?? '', to: period.to ?? '' }, label: 'Generate briefing' } : undefined} emptyText="Generate a portfolio briefing for the monitoring team." title="Briefing" />
          </CardBody>
        </Card>
      </Container>
      <Container>
        <CashFlowChart series={summary.series} title="Portfolio cash flow trend" />
      </Container>
      <Container>
        <Card>
          <CardHeader title="Companies" description="Estimated balance is the opening balance plus every posted transaction; the reported balance is the latest one a bank stated." action={paths.role !== 'company' ? <Link href={paths.companies} className="text-sm font-semibold text-brand-700 hover:underline">All companies</Link> : undefined} />
          {summary.companies.length === 0 ? (
            <EmptyState icon={BuildingOffice2Icon} title="No companies" description="Seed the registry to add portfolio companies." />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>Company</Th>
                  <Th className="text-right">Inflows</Th>
                  <Th className="text-right">Outflows</Th>
                  <Th className="text-right">Net</Th>
                  <Th className="text-right">Estimated balance</Th>
                  <Th>Liquidity</Th>
                  <Th className="text-right">Open alerts</Th>
                  <Th>Last activity</Th>
                </tr>
              </THead>
              <TBody>
                {summary.companies.map((c) => (
                  <Tr key={c.company.id}>
                    <Td>
                      <Link href={paths.company(c.company.id)} className="font-medium text-brand-700 hover:underline">
                        {c.company.name}
                      </Link>
                      <span className="block text-xs text-neutral-500">{c.company.sector}</span>
                    </Td>
                    <Td className="text-right tabular-nums">{formatNaira(c.flows.inflowsKobo)}</Td>
                    <Td className="text-right tabular-nums">{formatNaira(c.flows.outflowsKobo)}</Td>
                    <Td className={`text-right tabular-nums ${c.flows.netKobo < 0 ? 'text-amber-700' : ''}`}>{formatNaira(c.flows.netKobo)}</Td>
                    <Td className={`text-right tabular-nums font-medium ${c.estimatedBalanceKobo < 0 ? 'text-red-700' : ''}`}>{formatNaira(c.estimatedBalanceKobo)}</Td>
                    <Td>
                      {c.belowFloor ? <Badge tone="error">Below floor</Badge> : <Badge tone="success">Above floor</Badge>}
                      {c.mismatchCount > 0 ? (
                        <Badge tone="warning" className="ml-1">
                          {c.mismatchCount} balance mismatch{c.mismatchCount === 1 ? '' : 'es'}
                        </Badge>
                      ) : null}
                    </Td>
                    <Td className="text-right tabular-nums">{c.openAlerts}</Td>
                    <Td className="whitespace-nowrap text-neutral-600">{c.lastTransactionAt ? formatDate(c.lastTransactionAt) : '—'}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </Container>
      <Container>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_420px]">
          <Card>
            <CardHeader title="Recent transactions" description="Latest ten posted, newest first." action={<Link href={paths.transactions} className="text-sm font-semibold text-brand-700 hover:underline">Open register</Link>} />
            <RecentTransactions views={summary.recent} href={paths.transaction} />
          </Card>
          <Card>
            <CardHeader title="Outstanding risk alerts" description={`${summary.alerts.length} unresolved`} action={<Link href={paths.alerts} className="text-sm font-semibold text-brand-700 hover:underline">All alerts</Link>} />
            <OpenAlertsList alerts={summary.alerts} companies={names} paths={paths} />
          </Card>
        </div>
      </Container>
    </>
  );
}
