import { ClipboardDocumentListIcon } from '@heroicons/react/24/outline';
import type { AuditEntry } from '@/lib/domain/types';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { DateRangeButton } from '@/components/ui/date-range';
import { EmptyState } from '@/components/ui/empty-state';
import { SelectField } from '@/components/ui/select';
import { formatDateTime } from '@/lib/utils/format';
import { first, pageNumber, periodFrom, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { FilterChips, SearchBox } from './SearchBox';

const PAGE_SIZE = 25;
const ACTION_GROUPS = [
  { value: 'import', label: 'Imports' },
  { value: 'exception', label: 'Set-aside emails' },
  { value: 'loan', label: 'Loan facilities' },
  { value: 'statement', label: 'Statements' },
  { value: 'alert', label: 'Alerts' },
  { value: 'company', label: 'Companies' },
  { value: 'account', label: 'Accounts' },
  { value: 'user', label: 'Users' },
  { value: 'insight', label: 'AI insights' },
  { value: 'report', label: 'Reports' },
];

export interface AuditQuery {
  action: string;
  actorUserId: string;
  q: string;
  from?: string;
  to?: string;
}

export function readAuditQuery(sp: Search): AuditQuery {
  return { action: first(sp.action), actorUserId: first(sp.actor), q: first(sp.q).trim(), ...periodFrom(sp) };
}

/** Every import, threshold change, alert state change, observation, insight and report, filterable and searchable. */
export function AuditView({ entries, paths, users, sp, query }: { entries: AuditEntry[]; paths: PortalPaths; users: Map<string, string>; sp: Search; query: AuditQuery }) {
  const base = paths.audit;
  const href = (next: Partial<AuditQuery> & { page?: number }) => {
    const q = { ...query, ...next };
    return `${base}${queryString({ action: q.action, actor: q.actorUserId, q: q.q, from: q.from, to: q.to, page: (next.page ?? 1) > 1 ? next.page : undefined })}`;
  };
  const pageCount = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const columns: ListColumn[] = [
    { key: 'at', header: 'When', sortable: false },
    { key: 'who', header: 'Who', sortable: false },
    { key: 'action', header: 'Action', sortable: false },
    { key: 'entity', header: 'Entity', sortable: false, hideBelow: 'xl' },
    { key: 'details', header: 'Details', sortable: false },
  ];
  const rows: ListRow[] = entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((e) => ({
    id: e.id,
    name: e.action,
    href: base,
    cells: [
      <span key="a" className="whitespace-nowrap">
        {formatDateTime(e.at)}
      </span>,
      <span key="w">{users.get(e.actorUserId) ?? e.actorUserId}</span>,
      <span key="ac" className="font-mono text-xs text-[#292929]">
        {e.action}
      </span>,
      <TextWithSupport key="en" text={e.entityType} support={e.entityId} />,
      <span key="d" className="block max-w-[480px] truncate font-mono text-xs text-[#525252]" title={JSON.stringify(e.details)}>
        {JSON.stringify(e.details)}
      </span>,
    ],
  }));
  const chips = [
    ...(query.action ? [{ label: ACTION_GROUPS.find((a) => a.value === query.action)?.label ?? query.action, href: href({ action: '' }) }] : []),
    ...(query.actorUserId ? [{ label: users.get(query.actorUserId) ?? query.actorUserId, href: href({ actorUserId: '' }) }] : []),
    ...(query.from || query.to ? [{ label: `${query.from ?? '…'} to ${query.to ?? '…'}`, href: href({ from: undefined, to: undefined }) }] : []),
    ...(query.q ? [{ label: `“${query.q}”`, href: href({ q: '' }) }] : []),
  ];
  const hidden: Record<string, string> = { ...(query.action ? { action: query.action } : {}), ...(query.actorUserId ? { actor: query.actorUserId } : {}), ...(query.from ? { from: query.from } : {}), ...(query.to ? { to: query.to } : {}), ...(query.q ? { q: query.q } : {}) };
  return (
    <>
      <PageHeader home={{ href: paths.home, label: paths.homeLabel }} crumbs={[{ label: 'Audit log' }]} title="Audit log" description="Every import, threshold change, alert state change, observation, AI insight and report, newest first." />
      <Container>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <form method="get" action={base} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto] lg:items-end">
              {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
              {query.from ? <input type="hidden" name="from" value={query.from} /> : null}
              {query.to ? <input type="hidden" name="to" value={query.to} /> : null}
              <SelectField id="au-action" name="action" label="Action" size="sm" placeholder="All actions" defaultValue={query.action} options={[{ value: '', label: 'All actions' }, ...ACTION_GROUPS]} />
              <SelectField id="au-actor" name="actor" label="User" size="sm" placeholder="Everyone" defaultValue={query.actorUserId} options={[{ value: '', label: 'Everyone' }, { value: 'system', label: 'System (inbox)' }, ...[...users.entries()].map(([id, name]) => ({ value: id, label: name }))]} />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-neutral-700">Date range</span>
                <DateRangeButton action={base} from={query.from ?? ''} to={query.to ?? ''} hidden={{ ...hidden, from: '', to: '' }} />
              </div>
              <Button type="submit" variant="secondary" size="md">
                Apply filters
              </Button>
            </form>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <SearchBox action={base} value={query.q} placeholder="Search entity, action or details" hidden={{ ...hidden, q: '' }} />
              <FilterChips chips={chips} clearHref={base} />
            </div>
          </div>
          <ListTableCard title="Activity" columns={columns} rows={rows} rowMenu={false} empty={<EmptyState icon={ClipboardDocumentListIcon} title={chips.length ? 'Nothing matches' : 'Nothing recorded yet'} />} page={page} pageCount={pageCount} total={entries.length} totalLabel={['entry', 'entries']} hrefForPage={(p) => href({ page: p })} />
        </div>
      </Container>
    </>
  );
}
