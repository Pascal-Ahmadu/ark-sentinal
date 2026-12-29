import Link from 'next/link';
import { BellAlertIcon } from '@heroicons/react/24/outline';
import type { Alert, AlertRule, AlertSeverity, AlertStatus, Company } from '@/lib/domain/types';
import { Badge, toneFor } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { Tabs } from '@/components/ui/tabs';
import { formatDate, formatDateTime, RULE_LABEL, titleCase } from '@/lib/utils/format';
import { first, many, pageNumber, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { FilterPanel, type FilterGroup } from './FilterPanel';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { FilterChips, SearchBox } from './SearchBox';
import { applySort } from './sort';

const PAGE_SIZE = 15;
const STATUS_TABS: { key: '' | AlertStatus; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'acknowledged', label: 'Acknowledged' },
  { key: 'resolved', label: 'Resolved' },
];
const severityRank: Record<AlertSeverity, number> = { high: 0, medium: 1, low: 2 };
const RULES = Object.keys(RULE_LABEL) as AlertRule[];

/**
 * Alerts in the list-page pattern: status tabs with counts, search, a filter
 * panel (severity, rule, company) and a sortable, paged table. Every row opens
 * the alert's investigation page.
 */
export function AlertsListPage({ alerts, companies, paths, sp }: { alerts: Alert[]; companies: Company[]; paths: PortalPaths; sp: Search }) {
  const rawTab = first(sp.tab);
  const tab = STATUS_TABS.some((t) => t.key === rawTab) ? (rawTab as '' | AlertStatus) : '';
  const q = first(sp.q).trim();
  const severity = many(sp.severity).filter((x): x is AlertSeverity => x === 'high' || x === 'medium' || x === 'low');
  const rule = many(sp.rule).filter((x): x is AlertRule => (RULES as string[]).includes(x));
  const companyId = many(sp.companyId);
  const requestedPage = pageNumber(sp.page);
  const names = new Map(companies.map((c) => [c.id, c.name]));

  const href = (next: { tab?: '' | AlertStatus; q?: string; page?: number; severity?: string[]; rule?: string[]; companyId?: string[] }) => {
    const full = { tab, q, page: 1, severity, rule, companyId, ...next };
    return `${paths.alerts}${queryString({ tab: full.tab, q: full.q, severity: full.severity, rule: full.rule, companyId: full.companyId, page: full.page > 1 ? full.page : undefined, sort: first(sp.sort), dir: first(sp.dir) })}`;
  };

  const needle = q.toLowerCase();
  const searched = alerts.filter((a) => {
    if (severity.length && !severity.includes(a.severity)) return false;
    if (rule.length && !rule.includes(a.rule)) return false;
    if (companyId.length && !companyId.includes(a.companyId)) return false;
    return !needle || `${a.message} ${RULE_LABEL[a.rule]} ${names.get(a.companyId) ?? ''}`.toLowerCase().includes(needle);
  });
  const byTab = (t: '' | AlertStatus) => (t ? searched.filter((a) => a.status === t) : searched);
  const filtered = byTab(tab).sort((a, b) => {
    const ra = a.status === 'resolved' ? 1 : 0;
    const rb = b.status === 'resolved' ? 1 : 0;
    if (ra !== rb) return ra - rb;
    if (severityRank[a.severity] !== severityRank[b.severity]) return severityRank[a.severity] - severityRank[b.severity];
    return a.createdAt < b.createdAt ? 1 : -1;
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const sorted = applySort(
    filtered.map((a) => ({ a, sortValues: { alert: `${RULE_LABEL[a.rule]} ${a.message}`, company: names.get(a.companyId) ?? '', status: a.status, raised: a.createdAt, evidence: a.transactionIds.length } })),
    sp,
  ).map((x) => x.a);
  const pageRows = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const groups: FilterGroup[] = [
    { key: 'severity', label: 'Severity', type: 'checkbox', selected: severity, options: (['high', 'medium', 'low'] as AlertSeverity[]).map((s) => ({ value: s, label: titleCase(s), count: alerts.filter((a) => a.severity === s).length })) },
    { key: 'rule', label: 'Rule', type: 'checkbox', selected: rule, options: RULES.map((r) => ({ value: r, label: RULE_LABEL[r], count: alerts.filter((a) => a.rule === r).length })) },
    ...(companies.length > 1 ? [{ key: 'companyId', label: 'Company', type: 'checkbox' as const, selected: companyId, options: companies.map((c) => ({ value: c.id, label: c.name, count: alerts.filter((a) => a.companyId === c.id).length })) }] : []),
  ];
  const clearHref = href({ q: '', severity: [], rule: [], companyId: [] });

  const columns: ListColumn[] = [
    { key: 'alert', header: 'Alert' },
    { key: 'company', header: 'Company' },
    { key: 'status', header: 'Status' },
    { key: 'raised', header: 'Raised' },
    { key: 'evidence', header: 'Evidence', align: 'right' },
  ];
  const rows: ListRow[] = pageRows.map((a) => ({
    id: a.id,
    name: `${RULE_LABEL[a.rule]} on ${names.get(a.companyId) ?? a.companyId}`,
    href: paths.alert(a.id),
    cells: [
      <span key="a" className="flex min-w-[280px] max-w-[420px] flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <Link href={paths.alert(a.id)} className="font-medium text-neutral-900 hover:underline">
            {RULE_LABEL[a.rule]}
          </Link>
          <Badge tone={toneFor.severity[a.severity]}>{titleCase(a.severity)}</Badge>
        </span>
        <span className="text-neutral-600">{a.message}</span>
      </span>,
      <TextWithSupport key="c" text={names.get(a.companyId) ?? a.companyId} href={paths.company(a.companyId)} />,
      <span key="s" className="flex min-w-[140px] max-w-[240px] flex-col gap-1">
        <Badge tone={toneFor.alertStatus[a.status]} className="self-start">
          {titleCase(a.status)}
        </Badge>
        {a.status === 'resolved' ? <span className="text-xs text-neutral-600">{a.resolutionNote || `Resolved ${formatDateTime(a.resolvedAt)}`}</span> : null}
      </span>,
      <TextWithSupport key="r" text={formatDate(a.createdAt)} support={formatDateTime(a.createdAt).split(', ')[1] ?? ''} />,
      <span key="e" className="tabular-nums text-neutral-700">
        {a.transactionIds.length} txn{a.transactionIds.length === 1 ? '' : 's'}
      </span>,
    ],
  }));

  const chipList = [
    ...severity.map((x) => ({ label: `${titleCase(x)} severity`, href: href({ severity: severity.filter((y) => y !== x) }) })),
    ...rule.map((x) => ({ label: RULE_LABEL[x], href: href({ rule: rule.filter((y) => y !== x) }) })),
    ...companyId.map((x) => ({ label: names.get(x) ?? x, href: href({ companyId: companyId.filter((y) => y !== x) }) })),
    ...(q ? [{ label: `“${q}”`, href: href({ q: '' }) }] : []),
  ];

  return (
    <>
      <PageHeader home={{ href: paths.home, label: paths.homeLabel }} crumbs={[{ label: 'Alerts' }]} title="Risk alerts" description="Raised automatically by the rules engine after every import. Open an alert to see what triggered it, the transactions behind it and the officer’s observations.">
        <Tabs label="Alert status" items={STATUS_TABS.map((t) => ({ href: href({ tab: t.key }), label: t.label, active: tab === t.key, count: byTab(t.key).length }))} />
      </PageHeader>
      <Container>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <SearchBox action={paths.alerts} value={q} placeholder="Search by rule, message or company" hidden={{ tab, severity, rule, companyId }} />
              <FilterPanel basePath={paths.alerts} hidden={{ ...(tab ? { tab } : {}), ...(q ? { q } : {}) }} groups={groups} clearHref={clearHref} />
            </div>
            <FilterChips chips={chipList} clearHref={clearHref} />
          </div>
          <ListTableCard
            title={tab ? `${titleCase(tab)} alerts` : 'All alerts'}
            columns={columns}
            rows={rows}
            empty={<EmptyState icon={BellAlertIcon} title={q || tab || chipList.length ? 'No alerts match these filters' : 'No alerts'} description={q || tab || chipList.length ? 'Clear a filter or pick another tab.' : 'Alerts appear after an import when a rule condition is met.'} />}
            page={page}
            pageCount={pageCount}
            total={filtered.length}
            totalLabel="alert"
            hrefForPage={(p) => href({ page: p })}
          />
        </div>
      </Container>
    </>
  );
}
