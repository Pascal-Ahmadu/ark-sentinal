import { UsersIcon } from '@heroicons/react/24/outline';
import type { CounterpartySummary } from '@/lib/app/contract';
import { Badge } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { DateRangeButton } from '@/components/ui/date-range';
import { EmptyState } from '@/components/ui/empty-state';
import { CATEGORY_LABEL } from '@/lib/domain/categorise';
import { formatDate } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import { first, pageNumber, periodFrom, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { FilterChips, SearchBox } from './SearchBox';
import { applySort } from './sort';

const PAGE_SIZE = 15;

/** Who the money goes to and comes from: totals, share of outflows and the companies involved, per counterparty. */
export function CounterpartiesView({ counterparties, paths, sp }: { counterparties: CounterpartySummary[]; paths: PortalPaths; sp: Search }) {
  const base = `${paths.home}/counterparties`;
  const period = periodFrom(sp);
  const q = first(sp.q).trim();
  const href = (next: { page?: number; q?: string }) => `${base}${queryString({ q: next.q ?? q, from: period.from, to: period.to, page: (next.page ?? 1) > 1 ? next.page : undefined, sort: first(sp.sort), dir: first(sp.dir) })}`;
  const needle = q.toLowerCase();
  const filtered = counterparties.filter((c) => !needle || `${c.name} ${CATEGORY_LABEL[c.category]} ${c.companies.join(' ')}`.toLowerCase().includes(needle));
  const sorted = applySort(
    filtered.map((c) => ({ c, sortValues: { name: c.name, category: CATEGORY_LABEL[c.category], outflows: c.outflowsKobo, inflows: c.inflowsKobo, share: c.outflowShare, payments: c.debits + c.credits, last: c.lastSeenAt } })),
    sp,
  ).map((x) => x.c);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const totalOut = counterparties.reduce((n, c) => n + c.outflowsKobo, 0);
  const columns: ListColumn[] = [
    { key: 'name', header: 'Counterparty' },
    { key: 'category', header: 'Category', hideBelow: 'xl' },
    { key: 'outflows', header: 'Paid to them', align: 'right' },
    { key: 'share', header: 'Share of outflows', align: 'right' },
    { key: 'inflows', header: 'Received from them', align: 'right', hideBelow: 'lg' },
    { key: 'payments', header: 'Transactions', align: 'right', hideBelow: 'xl' },
    { key: 'last', header: 'Last seen', hideBelow: 'lg' },
  ];
  const rows: ListRow[] = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((c) => ({
    id: c.name,
    name: c.name,
    href: `${paths.transactions}${queryString({ q: c.name, from: period.from, to: period.to })}`,
    cells: [
      <TextWithSupport key="n" text={c.name} support={c.companies.join(', ')} href={`${paths.transactions}${queryString({ q: c.name, from: period.from, to: period.to })}`} />,
      <Badge key="c" tone="neutral" dot={false}>
        {CATEGORY_LABEL[c.category]}
      </Badge>,
      <span key="o" className="tabular-nums font-medium text-[#292929]">
        {c.outflowsKobo ? formatNaira(c.outflowsKobo) : '—'}
      </span>,
      <span key="s" className="flex items-center justify-end gap-2">
        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[#F1F1F1]" aria-hidden>
          <span className="block h-full bg-[#C9A227]" style={{ width: `${Math.min(100, Math.round(c.outflowShare * 100))}%` }} />
        </span>
        <span className="tabular-nums">{c.outflowsKobo ? `${(c.outflowShare * 100).toFixed(1)}%` : '—'}</span>
      </span>,
      <span key="i" className="tabular-nums text-[#10A957]">
        {c.inflowsKobo ? formatNaira(c.inflowsKobo) : '—'}
      </span>,
      <span key="p" className="tabular-nums">
        {c.debits + c.credits}
      </span>,
      <span key="l" className="whitespace-nowrap text-[#525252]">
        {formatDate(c.lastSeenAt)}
      </span>,
    ],
  }));
  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Counterparties' }]}
        title="Counterparty analysis"
        description={`${counterparties.length} counterparties across ${formatNaira(totalOut)} of outflows. Concentration above the configured share raises an alert.`}
        actions={<DateRangeButton action={base} from={period.from ?? ''} to={period.to ?? ''} hidden={q ? { q } : {}} placeholder="All dates" />}
      />
      <Container>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SearchBox action={base} value={q} placeholder="Search counterparty, category or company" hidden={{ ...(period.from ? { from: period.from } : {}), ...(period.to ? { to: period.to } : {}) }} />
            <FilterChips chips={q ? [{ label: `“${q}”`, href: href({ q: '' }) }] : []} />
          </div>
          <ListTableCard title="Counterparties" columns={columns} rows={rows} empty={<EmptyState icon={UsersIcon} title="No counterparties" description="Import notifications to see who the money moves with." />} page={page} pageCount={pageCount} total={filtered.length} totalLabel={['counterparty', 'counterparties']} hrefForPage={(p) => href({ page: p })} />
        </div>
      </Container>
    </>
  );
}
