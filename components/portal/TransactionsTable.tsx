import Link from 'next/link';
import type { TransactionView } from '@/lib/app/contract';
import { Badge, toneFor } from '@/components/ui/badge';
import { CATEGORY_LABEL } from '@/lib/domain/categorise';
import { formatDate, formatTime } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table';

export const TRANSACTION_COLUMNS: ListColumn[] = [
  { key: 'when', header: 'Date and time' },
  { key: 'company', header: 'Company · account' },
  { key: 'description', header: 'Description' },
  { key: 'counterparty', header: 'Counterparty', hideBelow: 'xl' },
  { key: 'category', header: 'Category', hideBelow: 'xl' },
  { key: 'reference', header: 'Reference' },
  { key: 'direction', header: 'Type' },
  { key: 'amount', header: 'Amount', align: 'right' },
  { key: 'reported', header: 'Reported balance', align: 'right', hideBelow: 'xl' },
];

export function transactionRow(v: TransactionView, href: (id: string) => string): ListRow {
  const t = v.transaction;
  return {
    id: t.id,
    name: `${t.reference} ${v.companyName}`,
    href: href(t.id),
    sortValues: {
      when: t.occurredAt,
      company: `${v.companyName} ${v.accountLabel}`,
      description: t.description,
      counterparty: t.counterparty ?? '',
      category: CATEGORY_LABEL[v.category],
      reference: t.reference,
      direction: t.direction,
      amount: t.direction === 'credit' ? t.amountKobo : -t.amountKobo,
      reported: t.reportedBalanceKobo ?? -1,
    },
    cells: [
      <TextWithSupport key="w" text={formatDate(t.occurredAt)} support={formatTime(t.occurredAt)} />,
      <TextWithSupport key="c" text={v.companyName} support={v.accountLabel} />,
      <TextWithSupport key="d" text={t.description || '—'} />,
      <span key="cp" className={t.counterparty ? 'text-[#292929]' : 'text-[#BDBDBD]'}>{t.counterparty ?? 'Not named'}</span>,
      <Badge key="cat" tone="neutral" dot={false}>
        {CATEGORY_LABEL[v.category]}
      </Badge>,
      <Link key="r" href={href(t.id)} className="font-mono text-sm text-brand-700 hover:underline">
        {t.reference}
      </Link>,
      <Badge key="t" tone={toneFor.direction[t.direction]}>
        {t.direction === 'credit' ? 'Credit' : 'Debit'}
      </Badge>,
      <span key="a" className={`font-medium tabular-nums ${t.direction === 'credit' ? 'text-emerald-700' : 'text-neutral-900'}`}>
        {t.direction === 'credit' ? '+' : '−'}
        {formatNaira(t.amountKobo)}
      </span>,
      <span key="b" className="tabular-nums text-neutral-700">
        {t.reportedBalanceKobo === null ? <span className="text-neutral-400">Not stated</span> : formatNaira(t.reportedBalanceKobo)}
      </span>,
    ],
  };
}

/** Paged register card. */
export function TransactionsTable(props: { title: string; views: TransactionView[]; href: (id: string) => string; page: number; pageCount: number; total: number; hrefForPage: (p: number) => string; empty: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <ListTableCard
      title={props.title}
      columns={TRANSACTION_COLUMNS}
      rows={props.views.map((v) => transactionRow(v, props.href))}
      empty={props.empty}
      page={props.page}
      pageCount={props.pageCount}
      total={props.total}
      totalLabel="transaction"
      hrefForPage={props.hrefForPage}
      actions={props.actions}
    />
  );
}

/** Compact, unpaged list for dashboards and alert evidence. */
export function RecentTransactions({ views, href, balances }: { views: TransactionView[]; href: (id: string) => string; balances?: Map<string, number> }) {
  if (views.length === 0) return <p className="px-6 py-8 text-center text-sm text-[#7C7C7C]">No transactions yet.</p>;
  return (
    <Table>
      <THead>
        <tr>
          <Th>When</Th>
          <Th>Company · account</Th>
          <Th>Description</Th>
          <Th>Reference</Th>
          <Th className="text-right">Amount</Th>
          {balances ? <Th className="text-right">Balance after</Th> : null}
        </tr>
      </THead>
      <TBody>
        {views.map((v) => {
          const t = v.transaction;
          return (
            <Tr key={t.id}>
              <Td className="whitespace-nowrap">
                {formatDate(t.occurredAt)} <span className="text-neutral-500">{formatTime(t.occurredAt)}</span>
              </Td>
              <Td>
                <span className="block font-medium text-neutral-900">{v.companyName}</span>
                <span className="block text-xs text-neutral-500">{v.accountLabel}</span>
              </Td>
              <Td>
                <span className="block">{t.description || '—'}</span>
                {t.counterparty ? <span className="block text-xs text-neutral-500">{t.counterparty}</span> : null}
              </Td>
              <Td>
                <Link href={href(t.id)} className="font-mono text-brand-700 hover:underline">
                  {t.reference}
                </Link>
              </Td>
              <Td className={`text-right tabular-nums font-medium ${t.direction === 'credit' ? 'text-emerald-700' : 'text-neutral-900'}`}>
                {t.direction === 'credit' ? '+' : '−'}
                {formatNaira(t.amountKobo)}
              </Td>
              {balances ? <Td className="text-right tabular-nums text-neutral-700">{balances.has(t.id) ? formatNaira(balances.get(t.id)!) : '—'}</Td> : null}
            </Tr>
          );
        })}
      </TBody>
    </Table>
  );
}
