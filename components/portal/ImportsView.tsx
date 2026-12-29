import Link from 'next/link';
import { ArrowUpTrayIcon } from '@heroicons/react/24/outline';
import type { ImportRun } from '@/lib/domain/types';
import { Badge, toneFor } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate, formatDateTime, formatDuration, titleCase } from '@/lib/utils/format';
import { first, pageNumber, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { ImportModal } from './ImportModal';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { applySort } from './sort';

const PAGE_SIZE = 10;

/** Import history as a table card; the "New import" button in its header opens the upload modal. */
export function ImportsView({ runs, paths, users, sp }: { runs: ImportRun[]; paths: PortalPaths; users: Map<string, string>; sp: Search }) {
  const href = (page: number) => `${paths.imports}${queryString({ page: page > 1 ? page : undefined, sort: first(sp.sort), dir: first(sp.dir) })}`;
  const sorted = applySort(
    runs.map((r) => ({ r, sortValues: { started: r.startedAt, file: r.fileName, by: users.get(r.actorUserId) ?? r.actorUserId, emails: r.emailsRead, posted: r.posted, duplicates: r.duplicates, setAside: r.setAside, status: r.status } })),
    sp,
  ).map((x) => x.r);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const onPage = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const columns: ListColumn[] = [
    { key: 'file', header: 'File' },
    { key: 'started', header: 'Started' },
    { key: 'by', header: 'Imported by', hideBelow: 'lg' },
    { key: 'emails', header: 'Emails', align: 'right', hideBelow: 'xl' },
    { key: 'posted', header: 'Posted', align: 'right' },
    { key: 'duplicates', header: 'Duplicates', align: 'right', hideBelow: 'xl' },
    { key: 'setAside', header: 'Set aside', align: 'right' },
    { key: 'status', header: 'Status' },
  ];
  const rows: ListRow[] = onPage.map((r) => ({
    id: r.id,
    name: r.fileName,
    href: paths.importRun(r.id),
    cells: [
      <TextWithSupport key="f" text={r.fileName} support={`${r.format.toUpperCase()} · ${formatDuration(r.startedAt, r.finishedAt)}`} href={paths.importRun(r.id)} />,
      <TextWithSupport key="s" text={formatDate(r.startedAt)} support={formatDateTime(r.startedAt).split(', ')[1] ?? ''} />,
      <span key="b">{users.get(r.actorUserId) ?? r.actorUserId}</span>,
      <span key="e" className="tabular-nums">
        {r.emailsRead}
      </span>,
      <span key="p" className="tabular-nums font-medium text-[#10A957]">
        {r.posted}
      </span>,
      <span key="d" className="tabular-nums">
        {r.duplicates}
      </span>,
      <span key="a" className="tabular-nums">
        {r.setAside}
      </span>,
      <Badge key="st" tone={toneFor.importStatus[r.status]}>
        {titleCase(r.status)}
      </Badge>,
    ],
  }));

  return (
    <>
      <PageHeader home={{ href: paths.home, label: paths.homeLabel }} crumbs={[{ label: 'Imports' }]} title="Imports" description="Upload bank email exports and review what each import posted, skipped or set aside. Importing the same file again changes nothing." />
      <Container>
        <ListTableCard
          title="Import history"
          columns={columns}
          rows={rows}
          actions={<ImportModal />}
          empty={
            <EmptyState
              icon={ArrowUpTrayIcon}
              title="No imports yet"
              description={
                <>
                  Use <strong>New import</strong> to upload the supplied export (<code>transaction_alerts.mbox</code> or the CSV twin) and populate the ledger.{' '}
                  <Link href={paths.home} className="text-brand-700 hover:underline">
                    Back to the dashboard
                  </Link>
                </>
              }
            />
          }
          page={page}
          pageCount={pageCount}
          total={runs.length}
          totalLabel="import"
          hrefForPage={href}
        />
      </Container>
    </>
  );
}
