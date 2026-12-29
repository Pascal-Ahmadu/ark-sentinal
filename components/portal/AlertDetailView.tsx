import Link from 'next/link';
import { BanknotesIcon } from '@heroicons/react/24/outline';
import type { AlertView } from '@/lib/app/contract';
import type { Insight, User } from '@/lib/domain/types';
import { Badge, toneFor } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate, formatDateTime, RULE_DESCRIPTION, RULE_LABEL, titleCase } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import type { PortalPaths } from '@/lib/server/portal';
import { queryString } from '@/lib/utils/search-params';
import { AlertReviewModal, type ReviewFact } from './AlertActions';
import { ListTableCard, type ListColumn } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { TRANSACTION_COLUMNS, transactionRow } from './TransactionsTable';

const KOBO_KEYS = /kobo$/i;
const DATE_KEYS = /(At|^from|^to)$/;

function describeDatum(key: string, value: number | string | null): ReviewFact {
  const label = key
    .replace(KOBO_KEYS, '')
    .replace(/([A-Z])/g, ' $1')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
  if (value === null) return { label, text: '—' };
  if (typeof value === 'number' && KOBO_KEYS.test(key)) return { label, text: formatNaira(value) };
  if (key === 'share' && typeof value === 'number') return { label, text: `${Math.round(value * 100)}%` };
  if (typeof value === 'string' && DATE_KEYS.test(key)) return { label, text: value.length === 10 ? formatDate(value) : formatDateTime(value) };
  return { label, text: String(value) };
}

/**
 * One table card: the transactions behind the alert with the estimated
 * balance after each. The trigger facts, the note trail and the officer's
 * controls live in the Review modal opened from the table header.
 */
export function AlertDetailView({ view, paths, authors, balances, explanation, aiConfigured }: { view: AlertView; paths: PortalPaths; authors: Map<string, User>; balances: Map<string, number>; explanation: { insight: Insight | null; stale: boolean }; aiConfigured: boolean }) {
  const { alert, company } = view;
  const columns: ListColumn[] = [...TRANSACTION_COLUMNS.filter((c) => c.key !== 'reported'), { key: 'balance', header: 'Balance after', align: 'right' }];
  const rows = view.transactions.map((v) => {
    const row = transactionRow(v, paths.transaction);
    const after = balances.get(v.transaction.id);
    return {
      ...row,
      cells: [
        ...row.cells.slice(0, 7),
        <span key="bal" className={`font-medium tabular-nums ${after !== undefined && after < company.liquidityFloorKobo ? 'text-[#FF5E5E]' : 'text-[#292929]'}`}>
          {after === undefined ? '—' : formatNaira(after)}
        </span>,
      ],
      sortValues: { ...row.sortValues, balance: after ?? null },
    };
  });

  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Alerts', href: paths.alerts }, { label: RULE_LABEL[alert.rule] }]}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {RULE_LABEL[alert.rule]}
            <Badge tone={toneFor.severity[alert.severity]}>{titleCase(alert.severity)}</Badge>
            <Badge tone={toneFor.alertStatus[alert.status]}>{titleCase(alert.status)}</Badge>
          </span>
        }
        description={
          <>
            <Link href={paths.company(company.id)} className="font-medium text-brand-700 hover:underline">
              {company.name}
            </Link>
            {' · raised '}
            {formatDateTime(alert.createdAt)}
            {' · '}
            {RULE_DESCRIPTION[alert.rule]}
          </>
        }
      />
      <Container>
        <ListTableCard
          title="Underlying transactions"
          columns={columns}
          rows={rows}
          actions={
            <AlertReviewModal
              alertId={alert.id}
              status={alert.status}
              severity={alert.severity}
              message={alert.message}
              facts={Object.entries(alert.data).map(([k, v]) => describeDatum(k, v))}
              notes={view.observations.map((o) => ({ id: o.id, text: o.text, author: authors.get(o.authorUserId)?.name ?? o.authorUserId, at: formatDateTime(o.createdAt) }))}
              resolution={alert.status === 'resolved' ? `Resolved ${formatDateTime(alert.resolvedAt)}${alert.resolutionNote ? ` · ${alert.resolutionNote}` : ''}` : null}
              canEdit={paths.role === 'officer'}
              canGenerate={paths.role !== 'company'}
              explanation={explanation}
              aiConfigured={aiConfigured}
              refBase={`${paths.transactions}${queryString({ companyId: company.id })}&q=`}
            />
          }
          empty={<EmptyState icon={BanknotesIcon} title="No transactions attached" description="This alert was raised without transaction evidence." />}
          page={1}
          pageCount={1}
          total={rows.length}
          totalLabel="transaction"
          hrefForPage={() => paths.alert(alert.id)}
        />
      </Container>
    </>
  );
}
