import { BanknotesIcon } from '@heroicons/react/24/outline';
import type { CompanySummary, TransactionView } from '@/lib/app/contract';
import { accountLabel } from '@/lib/app/monitoring-app';
import type { BankAccount, Direction, TransactionCategory } from '@/lib/domain/types';
import { CATEGORIES, CATEGORY_LABEL } from '@/lib/domain/categorise';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { DateRangeButton } from '@/components/ui/date-range';
import { EmptyState } from '@/components/ui/empty-state';
import { SelectField } from '@/components/ui/select';
import { first, pageNumber, periodFrom, queryString, type Search } from '@/lib/utils/search-params';
import { formatNaira } from '@/lib/utils/money';
import { formatDate } from '@/lib/utils/format';
import { watDate } from '@/lib/domain/ledger';
import type { PortalPaths } from '@/lib/server/portal';
import { applySort } from './sort';
import { PageHeader } from './PageHeader';
import { FilterChips, SearchBox } from './SearchBox';
import { ExportButton } from './ListTableCard';
import { TransactionsTable, transactionRow, type TransactionGroup } from './TransactionsTable';

const PAGE_SIZE = 20;

export interface RegisterQuery {
  companyId: string;
  accountId: string;
  direction: Direction | '';
  category: TransactionCategory | '';
  from?: string;
  to?: string;
  q: string;
  page: number;
  /** CRM-style quick sort; column headers still override it. */
  order: SortOrder | '';
  /** Group rows under headings with a count and subtotal per group. */
  group: GroupBy | '';
}

export type SortOrder = 'newest' | 'oldest' | 'amount_desc' | 'amount_asc';
export type GroupBy = 'company' | 'account' | 'day' | 'type' | 'category' | 'counterparty';

export const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'amount_desc', label: 'Largest amount first' },
  { value: 'amount_asc', label: 'Smallest amount first' },
];
export const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: 'company', label: 'Company' },
  { value: 'account', label: 'Bank account' },
  { value: 'day', label: 'Day' },
  { value: 'type', label: 'Credit or debit' },
  { value: 'category', label: 'Category' },
  { value: 'counterparty', label: 'Counterparty' },
];
const SORT_PARAMS: Record<SortOrder, { sort: string; dir: 'asc' | 'desc' }> = {
  newest: { sort: 'when', dir: 'desc' },
  oldest: { sort: 'when', dir: 'asc' },
  amount_desc: { sort: 'magnitude', dir: 'desc' },
  amount_asc: { sort: 'magnitude', dir: 'asc' },
};

/** Reads the register's URL state once, so the page and the view agree on it. */
export function readRegisterQuery(sp: Search): RegisterQuery {
  const direction = first(sp.direction);
  const category = first(sp.category);
  return {
    companyId: first(sp.companyId),
    accountId: first(sp.accountId),
    direction: direction === 'credit' || direction === 'debit' ? direction : '',
    category: (CATEGORIES as string[]).includes(category) ? (category as TransactionCategory) : '',
    ...periodFrom(sp),
    q: first(sp.q).trim(),
    page: pageNumber(sp.page),
    order: SORT_OPTIONS.some((o) => o.value === first(sp.order)) ? (first(sp.order) as SortOrder) : '',
    group: GROUP_OPTIONS.some((o) => o.value === first(sp.group)) ? (first(sp.group) as GroupBy) : '',
  };
}

/** The heading a transaction falls under for the chosen grouping. */
function groupOf(v: TransactionView, by: GroupBy): { key: string; label: string } {
  const t = v.transaction;
  switch (by) {
    case 'company':
      return { key: t.companyId, label: v.companyName };
    case 'account':
      return { key: t.accountId, label: `${v.companyName} · ${v.accountLabel}` };
    case 'day': {
      const d = watDate(t.occurredAt);
      return { key: d, label: formatDate(d) };
    }
    case 'type':
      return t.direction === 'credit' ? { key: 'credit', label: 'Credits' } : { key: 'debit', label: 'Debits' };
    case 'category':
      return { key: v.category, label: CATEGORY_LABEL[v.category] };
    case 'counterparty':
      return t.counterparty ? { key: t.counterparty.toLowerCase(), label: t.counterparty } : { key: '', label: 'No counterparty named' };
  }
}

/**
 * The searchable transaction register: filters by company, account, type and
 * date range, free-text search, sortable columns and paging, all in the URL
 * so a view can be shared. The rows are already scoped by the app layer.
 */
export function TransactionsRegister({
  paths,
  views,
  companies,
  accounts,
  query,
  sp,
  lockedCompany,
}: {
  paths: PortalPaths;
  views: TransactionView[];
  companies: CompanySummary[];
  accounts: BankAccount[];
  query: RegisterQuery;
  sp: Search;
  /** For the company portal: the one company the viewer belongs to. */
  lockedCompany?: { id: string; name: string };
}) {
  const href = (next: Partial<RegisterQuery>) => {
    const q = { ...query, page: 1, ...next };
    return `${paths.transactions}${queryString({ companyId: q.companyId, accountId: q.accountId, direction: q.direction, category: q.category, from: q.from, to: q.to, q: q.q, order: q.order, group: q.group, page: q.page > 1 ? q.page : undefined, sort: first(sp.sort), dir: first(sp.dir) })}`;
  };
  // A column header click wins; otherwise the quick sort; otherwise the app's posting order.
  const sortParams: Search = first(sp.sort) ? sp : query.order ? { sort: [SORT_PARAMS[query.order].sort], dir: [SORT_PARAMS[query.order].dir] } : {};
  const sortedFlat = applySort(
    views.map((v) => transactionRow(v, paths.transaction)).map((row, i) => ({ row, v: views[i], sortValues: row.sortValues })),
    sortParams,
  );
  // Grouping keeps each group's rows contiguous (groups in label order, stable within), then pages the whole list.
  const withGroup = query.group ? sortedFlat.map((x) => ({ ...x, g: groupOf(x.v, query.group as GroupBy) })) : null;
  const sorted = withGroup ? [...withGroup].sort((a, b) => a.g.label.localeCompare(b.g.label, 'en', { numeric: true })) : sortedFlat;
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const pageSlice = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageViews = pageSlice.map((x) => x.v);
  const groups: TransactionGroup[] | undefined = withGroup
    ? (pageSlice as NonNullable<typeof withGroup>).reduce<TransactionGroup[]>((acc, x) => {
        const g = x.g;
        const last = acc.at(-1);
        if (last && last.key === g.key) last.views.push(x.v);
        else {
          const all = withGroup.filter((y) => y.g.key === g.key).map((y) => y.v);
          const credits = all.filter((v) => v.transaction.direction === 'credit').reduce((n, v) => n + v.transaction.amountKobo, 0);
          const debits = all.filter((v) => v.transaction.direction === 'debit').reduce((n, v) => n + v.transaction.amountKobo, 0);
          acc.push({ key: g.key, label: g.label, views: [x.v], summary: `${all.length} transaction${all.length === 1 ? '' : 's'} · in ${formatNaira(credits)} · out ${formatNaira(debits)}` });
        }
        return acc;
      }, [])
    : undefined;
  const inflows = views.filter((v) => v.transaction.direction === 'credit').reduce((n, v) => n + v.transaction.amountKobo, 0);
  const outflows = views.filter((v) => v.transaction.direction === 'debit').reduce((n, v) => n + v.transaction.amountKobo, 0);

  const companyName = (id: string) => companies.find((c) => c.company.id === id)?.company.name ?? lockedCompany?.name ?? id;
  const visibleAccounts = accounts.filter((a) => !query.companyId || a.companyId === query.companyId);
  const chips = [
    ...(query.companyId && !lockedCompany ? [{ label: companyName(query.companyId), href: href({ companyId: '', accountId: '' }) }] : []),
    ...(query.accountId ? [{ label: accounts.find((a) => a.id === query.accountId) ? accountLabel(accounts.find((a) => a.id === query.accountId)!) : query.accountId, href: href({ accountId: '' }) }] : []),
    ...(query.direction ? [{ label: query.direction === 'credit' ? 'Credits' : 'Debits', href: href({ direction: '' }) }] : []),
    ...(query.category ? [{ label: CATEGORY_LABEL[query.category], href: href({ category: '' }) }] : []),
    ...(query.from || query.to ? [{ label: `${query.from ?? '…'} to ${query.to ?? '…'}`, href: href({ from: undefined, to: undefined }) }] : []),
    ...(query.q ? [{ label: `“${query.q}”`, href: href({ q: '' }) }] : []),
    ...(query.group ? [{ label: `Grouped by ${GROUP_OPTIONS.find((o) => o.value === query.group)?.label.toLowerCase()}`, href: href({ group: '' }) }] : []),
  ];
  const hidden: Record<string, string> = {
    ...(query.companyId ? { companyId: query.companyId } : {}),
    ...(query.accountId ? { accountId: query.accountId } : {}),
    ...(query.direction ? { direction: query.direction } : {}),
    ...(query.category ? { category: query.category } : {}),
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
    ...(query.q ? { q: query.q } : {}),
    ...(query.order ? { order: query.order } : {}),
    ...(query.group ? { group: query.group } : {}),
  };

  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Transactions' }]}
        title="Transactions"
        description={`${views.length.toLocaleString()} posted transaction${views.length === 1 ? '' : 's'} match · inflows ${formatNaira(inflows)} · outflows ${formatNaira(outflows)}`}
      />
      <Container>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <form method="get" action={paths.transactions} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end xl:grid-cols-[1fr_1fr_1fr_1fr_auto_1fr_1fr_auto]">
              {query.from ? <input type="hidden" name="from" value={query.from} /> : null}
              {query.to ? <input type="hidden" name="to" value={query.to} /> : null}
              {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
              {lockedCompany ? (
                <input type="hidden" name="companyId" value={lockedCompany.id} />
              ) : (
                <SelectField id="f-company" name="companyId" label="Company" size="sm" placeholder="All companies" defaultValue={query.companyId} options={[{ value: '', label: 'All companies' }, ...companies.map((c) => ({ value: c.company.id, label: c.company.name }))]} />
              )}
              <SelectField id="f-account" name="accountId" label="Account" size="sm" placeholder="All accounts" defaultValue={query.accountId} options={[{ value: '', label: 'All accounts' }, ...visibleAccounts.map((a) => ({ value: a.id, label: `${companyName(a.companyId)} · ${accountLabel(a)}` }))]} />
              <SelectField id="f-direction" name="direction" label="Type" size="sm" placeholder="Credits and debits" defaultValue={query.direction} options={[{ value: '', label: 'Credits and debits' }, { value: 'credit', label: 'Credits only' }, { value: 'debit', label: 'Debits only' }]} />
              <SelectField id="f-category" name="category" label="Category" size="sm" placeholder="All categories" defaultValue={query.category} options={[{ value: '', label: 'All categories' }, ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))]} />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-neutral-700">Date range</span>
                <DateRangeButton action={paths.transactions} from={query.from ?? ''} to={query.to ?? ''} hidden={{ ...hidden, from: '', to: '' }} />
              </div>
              <SelectField id="f-order" name="order" label="Sort by" size="sm" placeholder="Posting order" defaultValue={query.order} options={[{ value: '', label: 'Posting order' }, ...SORT_OPTIONS]} />
              <SelectField id="f-group" name="group" label="Group by" size="sm" placeholder="No grouping" defaultValue={query.group} options={[{ value: '', label: 'No grouping' }, ...GROUP_OPTIONS]} />
              <Button type="submit" variant="secondary" size="md">
                Apply filters
              </Button>
            </form>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <SearchBox action={paths.transactions} value={query.q} placeholder="Search reference, description or counterparty" hidden={{ ...hidden, q: '' }} />
              <FilterChips chips={chips} clearHref={paths.transactions} />
            </div>
          </div>
          <TransactionsTable
            title="Posted transactions"
            views={pageViews}
            groups={groups}
            href={paths.transaction}
            page={page}
            pageCount={pageCount}
            total={views.length}
            hrefForPage={(p) => href({ page: p })}
            actions={<ExportButton href={`/api/export/transactions${queryString({ companyId: query.companyId, accountId: query.accountId, direction: query.direction, from: query.from, to: query.to, q: query.q })}`} />}
            empty={<EmptyState icon={BanknotesIcon} title={chips.length ? 'No transactions match these filters' : 'No transactions yet'} description={chips.length ? 'Clear a filter to widen the search.' : 'Transactions appear here once a notification export has been imported.'} />}
          />
        </div>
      </Container>
    </>
  );
}
