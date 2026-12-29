import Link from 'next/link';
import { BuildingOffice2Icon } from '@heroicons/react/24/outline';
import type { CompanySummary } from '@/lib/app/contract';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { Tabs } from '@/components/ui/tabs';
import { formatDate } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import { first, pageNumber, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { NewCompanyModal } from './CompanyForms';
import { ExportButton, ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { FilterChips, SearchBox } from './SearchBox';
import { applySort } from './sort';

const PAGE_SIZE = 10;
type Tab = '' | 'below_floor' | 'open_alerts';
const TABS: { key: Tab; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'below_floor', label: 'Below liquidity floor' },
  { key: 'open_alerts', label: 'With open alerts' },
];

/**
 * Companies in the list-page pattern: tabs, search, a sortable paged table
 * card, each row opening the company's profile (its details page).
 */
export function CompaniesTable({ companies, paths, sp }: { companies: CompanySummary[]; paths: PortalPaths; sp: Search }) {
  const rawTab = first(sp.tab);
  const tab: Tab = TABS.some((t) => t.key === rawTab) ? (rawTab as Tab) : '';
  const q = first(sp.q).trim();
  const href = (next: { tab?: Tab; q?: string; page?: number }) => {
    const full = { tab, q, page: 1, ...next };
    return `${paths.companies}${queryString({ tab: full.tab, q: full.q, page: full.page > 1 ? full.page : undefined, sort: first(sp.sort), dir: first(sp.dir) })}`;
  };
  const needle = q.toLowerCase();
  const searched = companies.filter((c) => !needle || `${c.company.name} ${c.company.sector}`.toLowerCase().includes(needle));
  const byTab = (t: Tab) => (t === 'below_floor' ? searched.filter((c) => c.belowFloor) : t === 'open_alerts' ? searched.filter((c) => c.openAlerts > 0) : searched);
  const filtered = byTab(tab);
  const sorted = applySort(
    filtered.map((c) => ({
      c,
      sortValues: {
        company: c.company.name,
        inflows: c.flows.inflowsKobo,
        outflows: c.flows.outflowsKobo,
        net: c.flows.netKobo,
        balance: c.estimatedBalanceKobo,
        liquidity: c.belowFloor ? 0 : 1,
        alerts: c.openAlerts,
      },
    })),
    sp,
  ).map((x) => x.c);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const rowsOnPage = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const columns: ListColumn[] = [
    { key: 'company', header: 'Company' },
    { key: 'balance', header: 'Estimated balance', align: 'right' },
    { key: 'liquidity', header: 'Liquidity' },
    { key: 'inflows', header: 'Inflows', align: 'right' },
    { key: 'outflows', header: 'Outflows', align: 'right' },
    { key: 'net', header: 'Net cash flow', align: 'right' },
    { key: 'alerts', header: 'Open alerts', align: 'right' },
  ];
  const rows: ListRow[] = rowsOnPage.map((c) => ({
    id: c.company.id,
    name: c.company.name,
    href: paths.company(c.company.id),
    cells: [
      <span key="n" className="flex items-center gap-2">
        <Avatar name={c.company.name} size={32} tone="neutral" />
        <TextWithSupport text={c.company.name} support={`${c.company.sector} · ${c.transactionCount} transactions · last activity ${c.lastTransactionAt ? formatDate(c.lastTransactionAt) : 'none'}`} href={paths.company(c.company.id)} />
      </span>,
      <span key="b" className="flex flex-col items-end gap-0.5">
        <span className={`font-medium tabular-nums ${c.estimatedBalanceKobo < 0 ? 'text-red-700' : 'text-neutral-900'}`}>{formatNaira(c.estimatedBalanceKobo)}</span>
        <Badge tone="brand">Estimated</Badge>
      </span>,
      <span key="l" className="flex flex-col items-start gap-1">
        {c.belowFloor ? <Badge tone="error" className="whitespace-nowrap">Below floor</Badge> : <Badge tone="success" className="whitespace-nowrap">Above floor</Badge>}
        <span className="whitespace-nowrap text-xs text-neutral-500">Floor {formatNaira(c.company.liquidityFloorKobo)}</span>
        {c.mismatchCount > 0 ? (
          <Badge tone="warning">
            {c.mismatchCount} balance mismatch{c.mismatchCount === 1 ? '' : 'es'}
          </Badge>
        ) : null}
      </span>,
      <span key="i" className="tabular-nums text-neutral-900">
        {formatNaira(c.flows.inflowsKobo)}
      </span>,
      <span key="o" className="tabular-nums text-neutral-900">
        {formatNaira(c.flows.outflowsKobo)}
      </span>,
      <span key="t" className={`font-medium tabular-nums ${c.flows.netKobo < 0 ? 'text-amber-700' : 'text-neutral-900'}`}>
        {formatNaira(c.flows.netKobo)}
      </span>,
      <span key="a" className="tabular-nums">
        {c.openAlerts > 0 ? (
          <Link href={`${paths.alerts}${queryString({ companyId: c.company.id, tab: 'open' })}`} className="font-medium text-brand-700 hover:underline">
            {c.openAlerts}
          </Link>
        ) : (
          <span className="text-neutral-500">0</span>
        )}
      </span>,
    ],
  }));
  const chips = q ? [{ label: `“${q}”`, href: href({ q: '' }) }] : [];

  return (
    <>
      <PageHeader home={{ href: paths.home, label: paths.homeLabel }} crumbs={[{ label: 'Companies' }]} title="Portfolio companies" description="Liquidity position, cash flows and open alerts for each company. Open a row for the full profile.">
        <Tabs label="Company filter" items={TABS.map((t) => ({ href: href({ tab: t.key }), label: t.label, active: tab === t.key, count: byTab(t.key).length }))} />
      </PageHeader>
      <Container>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SearchBox action={paths.companies} value={q} placeholder="Search by company or sector" hidden={{ tab }} />
            <FilterChips chips={chips} clearHref={href({ q: '' })} />
          </div>
          <ListTableCard
            title={tab ? TABS.find((t) => t.key === tab)!.label : 'All companies'}
            columns={columns}
            rows={rows}
            actions={
              <>
                <ExportButton href="/api/export/companies" />
                {paths.role === 'officer' ? <NewCompanyModal /> : null}
              </>
            }
            empty={<EmptyState icon={BuildingOffice2Icon} title={q || tab ? 'No companies match' : 'No companies'} description={q || tab ? 'Clear the search or pick another tab.' : 'Seed the registry to add portfolio companies.'} />}
            page={page}
            pageCount={pageCount}
            total={filtered.length}
            totalLabel={['company', 'companies']}
            hrefForPage={(p) => href({ page: p })}
          />
        </div>
      </Container>
    </>
  );
}
