import Link from 'next/link';
import type { StatementView } from '@/lib/app/contract';
import { accountLabel } from '@/lib/app/monitoring-app';
import { Badge, toneFor } from '@/components/ui/badge';
import { Card, CardBody, CardHeader, Stat } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import type { BankStatementLine, Kobo } from '@/lib/domain/types';
import { formatDate, formatDateTime } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import { first, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { PageHeader } from './PageHeader';
import { RecentTransactions } from './TransactionsTable';

const STATUS_LABEL: Record<BankStatementLine['status'], string> = {
  matched: 'Matched',
  mismatched: 'Amount differs',
  statement_only: 'Not in register',
};

function BalanceRow({ label, statementKobo, ledgerKobo }: { label: string; statementKobo: Kobo | null; ledgerKobo: Kobo }) {
  const difference = statementKobo === null ? null : statementKobo - ledgerKobo;
  return (
    <Tr>
      <Td className="font-medium text-[#292929]">{label}</Td>
      <Td className="text-right">
        {statementKobo === null ? (
          <span className="text-[#BDBDBD]">None stated</span>
        ) : (
          <>
            <span className="tabular-nums text-[#292929]">{formatNaira(statementKobo)}</span>{' '}
            <Badge tone="neutral">Reported</Badge>
          </>
        )}
      </Td>
      <Td className="text-right">
        <span className="tabular-nums text-[#292929]">{formatNaira(ledgerKobo)}</span> <Badge tone="brand">Estimated</Badge>
      </Td>
      <Td className="text-right">
        {difference === null ? (
          <span className="text-[#BDBDBD]">Not comparable</span>
        ) : difference === 0 ? (
          <Badge tone="success">Agrees</Badge>
        ) : (
          <Badge tone="error">{formatNaira(difference)} off</Badge>
        )}
      </Td>
    </Tr>
  );
}

/**
 * One stored reconciliation: summary tiles, the balance agreement against the
 * running estimate, and one tabbed card holding the statement lines and the
 * register transactions the statement missed.
 */
export function StatementDetailView({ view, paths, sp, uploadedByName }: { view: StatementView; paths: PortalPaths; sp: Search; uploadedByName: string }) {
  const { statement, account, company, lines, missing } = view;
  const tab = first(sp.tab) === 'missing' ? 'missing' : 'lines';
  const self = paths.statement(statement.id);
  const period = statement.periodFrom && statement.periodTo ? `period ${formatDate(statement.periodFrom)} to ${formatDate(statement.periodTo)}` : 'no period stated';
  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Statements', href: paths.statements }, { label: statement.fileName }]}
        title={statement.fileName}
        description={`${accountLabel(account)} · ${company.name} · ${period} · uploaded ${formatDateTime(statement.createdAt)} by ${uploadedByName}`}
      />
      <Container>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Matched" value={statement.matched} hint="Statement lines found in the register." />
          <Stat label="Amount differs" value={statement.mismatched} tone={statement.mismatched > 0 ? 'warn' : 'default'} hint="Same reference, different amount or direction." />
          <Stat label="On statement only" value={statement.statementOnly} tone={statement.statementOnly > 0 ? 'bad' : 'default'} hint="Lines with no register transaction." />
          <Stat label="Missing from register" value={statement.ledgerOnly} tone={statement.ledgerOnly > 0 ? 'bad' : 'default'} hint="Posted transactions the statement lacks." />
        </dl>
      </Container>
      <Container>
        <Card>
          <CardHeader title="Balance agreement" description="The statement's stated balances against the running estimate from the opening balance and posted transactions; the two are never merged." />
          <Table>
            <THead>
              <tr>
                <Th>Balance</Th>
                <Th className="text-right">Statement</Th>
                <Th className="text-right">Register estimate</Th>
                <Th className="text-right">Difference</Th>
              </tr>
            </THead>
            <TBody>
              <BalanceRow label="Opening" statementKobo={statement.statementOpeningKobo} ledgerKobo={statement.ledgerOpeningKobo} />
              <BalanceRow label="Closing" statementKobo={statement.statementClosingKobo} ledgerKobo={statement.ledgerClosingKobo} />
            </TBody>
          </Table>
          {statement.issues.length > 0 ? (
            <CardBody>
              <p className="text-sm font-medium text-[#D9731A]">
                {statement.issues.length} row{statement.issues.length === 1 ? ' was' : 's were'} unreadable and left out of the matching:
              </p>
              <ul className="mt-1 list-inside list-disc text-sm text-[#525252]">
                {statement.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </CardBody>
          ) : null}
        </Card>
      </Container>
      <Container>
        <Card>
          <CardHeader title="Reconciliation detail" description="Every statement line with its match result, and the register transactions the statement missed." />
          <div className="px-6 pt-4">
            <Tabs
              label="Reconciliation detail"
              items={[
                { href: self, label: 'Statement lines', active: tab === 'lines', count: statement.linesRead },
                { href: `${self}?tab=missing`, label: 'Missing from the statement', active: tab === 'missing', count: statement.ledgerOnly },
              ]}
            />
          </div>
          {tab === 'lines' ? (
            <Table>
              <THead>
                <tr>
                  <Th className="text-right">Line</Th>
                  <Th>Date</Th>
                  <Th>Description</Th>
                  <Th>Reference</Th>
                  <Th>Type</Th>
                  <Th className="text-right">Amount</Th>
                  <Th className="text-right">Balance</Th>
                  <Th>Status</Th>
                </tr>
              </THead>
              <TBody>
                {lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="text-right tabular-nums">{line.line}</Td>
                    <Td className="whitespace-nowrap">{formatDate(line.date)}</Td>
                    <Td>{line.description || <span className="text-[#BDBDBD]">No description</span>}</Td>
                    <Td>
                      {line.matchedTransactionId ? (
                        <Link href={paths.transaction(line.matchedTransactionId)} className="font-mono text-brand-700 hover:underline">
                          {line.reference || 'Open transaction'}
                        </Link>
                      ) : (
                        <span className="font-mono">{line.reference || <span className="text-[#BDBDBD]">None</span>}</span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={toneFor.direction[line.direction]}>{line.direction === 'credit' ? 'Credit' : 'Debit'}</Badge>
                    </Td>
                    <Td className="text-right">
                      <span className={`tabular-nums font-medium ${line.direction === 'credit' ? 'text-emerald-700' : 'text-neutral-900'}`}>
                        {line.direction === 'credit' ? '+' : '−'}
                        {formatNaira(line.amountKobo)}
                      </span>
                      {line.status === 'mismatched' && line.ledgerAmountKobo !== null ? (
                        <span className="block text-xs text-[#BDBDBD]">register: {formatNaira(line.ledgerAmountKobo)} {line.ledgerDirection}</span>
                      ) : null}
                    </Td>
                    <Td className="text-right tabular-nums">{line.balanceKobo === null ? <span className="text-[#BDBDBD]">None</span> : formatNaira(line.balanceKobo)}</Td>
                    <Td>
                      <Badge tone={toneFor.statementLine[line.status]}>{STATUS_LABEL[line.status]}</Badge>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          ) : missing.length === 0 ? (
            <EmptyState title="Nothing is missing" description="Every register transaction in the period appears on the statement." />
          ) : (
            <RecentTransactions views={missing} href={paths.transaction} />
          )}
        </Card>
      </Container>
    </>
  );
}
