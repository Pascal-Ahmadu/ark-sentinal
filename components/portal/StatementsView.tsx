import { ScaleIcon } from '@heroicons/react/24/outline';
import type { StatementListItem } from '@/lib/app/contract';
import { accountLabel } from '@/lib/app/monitoring-app';
import { Badge } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import type { BankAccount } from '@/lib/domain/types';
import { formatDate, formatTime } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import { first, pageNumber, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { FilterChips } from './SearchBox';
import { applySort } from './sort';
import { StatementUploadModal } from './StatementUploadModal';

const PAGE_SIZE = 10;

/**
 * Uploaded bank statements as a table card. Officers get the upload button
 * (the `accounts` prop); managers read the same table without it. When the
 * list arrives filtered to one company or account (a profile's "Bank
 * statements" link), `filterLabel` names the filter, shown as a crumb and a
 * removable chip so the narrowed list is never mistaken for the whole one.
 */
export function StatementsView({ items, paths, users, sp, accounts, filterLabel }: { items: StatementListItem[]; paths: PortalPaths; users: Map<string, string>; sp: Search; accounts?: { account: BankAccount; companyName: string }[]; filterLabel?: string }) {
  const href = (page: number) => `${paths.statements}${queryString({ page: page > 1 ? page : undefined, sort: first(sp.sort), dir: first(sp.dir), accountId: first(sp.accountId), companyId: first(sp.companyId) })}`;
  const sorted = applySort(
    items.map((x) => ({
      x,
      sortValues: {
        file: x.statement.fileName,
        account: `${accountLabel(x.account)} ${x.companyName}`,
        uploaded: x.statement.createdAt,
        matched: x.statement.matched,
        mismatched: x.statement.mismatched,
        statementOnly: x.statement.statementOnly,
        ledgerOnly: x.statement.ledgerOnly,
        balance: x.statement.differenceKobo ?? Number.MAX_SAFE_INTEGER,
      },
    })),
    sp,
  ).map((r) => r.x);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const onPage = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const columns: ListColumn[] = [
    { key: 'file', header: 'File' },
    { key: 'account', header: 'Account' },
    { key: 'uploaded', header: 'Uploaded', hideBelow: 'lg' },
    { key: 'matched', header: 'Matched', align: 'right' },
    { key: 'mismatched', header: 'Mismatched', align: 'right', hideBelow: 'xl' },
    { key: 'statementOnly', header: 'On statement only', align: 'right', hideBelow: 'xl' },
    { key: 'ledgerOnly', header: 'Missing from register', align: 'right', hideBelow: 'xl' },
    { key: 'balance', header: 'Closing balance' },
  ];
  const rows: ListRow[] = onPage.map(({ statement, account, companyName }) => ({
    id: statement.id,
    name: statement.fileName,
    href: paths.statement(statement.id),
    cells: [
      <TextWithSupport key="f" text={statement.fileName} support={`${statement.linesRead} lines`} href={paths.statement(statement.id)} />,
      <TextWithSupport key="a" text={accountLabel(account)} support={companyName} />,
      <TextWithSupport key="u" text={formatDate(statement.createdAt)} support={`${formatTime(statement.createdAt)} · ${users.get(statement.uploadedBy) ?? statement.uploadedBy}`} />,
      <span key="m" className="tabular-nums font-medium text-[#10A957]">
        {statement.matched}
      </span>,
      <span key="mm" className="tabular-nums">
        {statement.mismatched}
      </span>,
      <span key="so" className="tabular-nums">
        {statement.statementOnly}
      </span>,
      <span key="lo" className="tabular-nums">
        {statement.ledgerOnly}
      </span>,
      statement.differenceKobo === null ? (
        <Badge key="b" tone="neutral">
          No balance stated
        </Badge>
      ) : statement.differenceKobo === 0 ? (
        <Badge key="b" tone="success">
          Agrees
        </Badge>
      ) : (
        <Badge key="b" tone="error">
          {formatNaira(statement.differenceKobo)} off
        </Badge>
      ),
    ],
  }));

  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={filterLabel ? [{ label: 'Statements', href: paths.statements }, { label: filterLabel }] : [{ label: 'Statements' }]}
        title="Bank statements"
        description="Upload a bank statement for one account and reconcile it against the posted register. Reconciliation posts nothing: it only reports what matches, what is missing, and whether the balances agree."
      />
      <Container>
        {filterLabel ? (
          <div className="mb-6">
            <FilterChips chips={[{ label: filterLabel, href: paths.statements }]} />
          </div>
        ) : null}
        <ListTableCard
          title="Statements"
          columns={columns}
          rows={rows}
          actions={accounts ? <StatementUploadModal accounts={accounts.map(({ account, companyName }) => ({ id: account.id, label: `${accountLabel(account)} · ${companyName}` }))} /> : undefined}
          empty={
            <EmptyState
              icon={ScaleIcon}
              title="No statements yet"
              description={
                accounts ? (
                  <>
                    Use <strong>Upload statement</strong> to reconcile an account&apos;s CSV export against the register. Sample statements for the demo accounts are in <code>data/samples/</code>.
                  </>
                ) : (
                  'A monitoring officer has not reconciled a statement yet.'
                )
              }
            />
          }
          page={page}
          pageCount={pageCount}
          total={sorted.length}
          totalLabel="statement"
          hrefForPage={href}
        />
      </Container>
    </>
  );
}
