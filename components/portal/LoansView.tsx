import Link from 'next/link';
import { BanknotesIcon } from '@heroicons/react/24/outline';
import type { LoanPortfolioItem } from '@/lib/app/contract';
import { Badge, type Tone } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { FREQUENCY_LABEL } from '@/lib/domain/loans';
import { formatDate } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import { first, pageNumber, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { applySort } from './sort';

const PAGE_SIZE = 20;

const COLUMNS: ListColumn[] = [
  { key: 'company', header: 'Company' },
  { key: 'facility', header: 'Facility' },
  { key: 'instalment', header: 'Instalment', align: 'right', hideBelow: 'xl' },
  { key: 'next', header: 'Next due' },
  { key: 'progress', header: 'Paid · missed', align: 'right' },
  { key: 'outstanding', header: 'Outstanding', align: 'right', hideBelow: 'lg' },
  { key: 'status', header: 'Status' },
];

function status(item: LoanPortfolioItem): { tone: Tone; label: string; rank: number } {
  const s = item.schedule;
  if (s.missed > 0) return { tone: 'error', label: `${s.missed} missed`, rank: 0 };
  if (s.partial > 0) return { tone: 'warning', label: `${s.partial} partial`, rank: 1 };
  if (s.paid === item.loan.instalments) return { tone: 'success', label: 'Fully repaid', rank: 3 };
  return { tone: 'neutral', label: 'On schedule', rank: 2 };
}

/**
 * Every loan facility in the visible portfolio with where its repayment
 * schedule stands, worst first. Each row opens the company profile, where the
 * instalment-by-instalment detail and the Add facility button live.
 */
export function LoansView({ items, paths, sp }: { items: LoanPortfolioItem[]; paths: PortalPaths; sp: Search }) {
  const self = paths.loans;
  const href = (page: number) => `${self}${queryString({ page: page > 1 ? page : undefined, sort: first(sp.sort), dir: first(sp.dir) })}`;
  const rows: ListRow[] = items.map((item) => {
    const { loan, schedule } = item;
    const st = status(item);
    const target = `${paths.company(loan.companyId)}#loans`;
    return {
      id: loan.id,
      name: `${item.companyName} ${loan.lender}`,
      href: target,
      sortValues: { company: item.companyName, facility: `${loan.lender} ${loan.reference}`, instalment: loan.instalmentKobo, next: schedule.nextDue?.dueDate ?? '9999', progress: schedule.missed, outstanding: schedule.outstandingPrincipalKobo, status: st.rank },
      cells: [
        <Link key="c" href={target} className="font-medium text-brand-700 hover:underline">
          {item.companyName}
        </Link>,
        <TextWithSupport key="f" text={loan.lender} support={`${loan.reference} · ${FREQUENCY_LABEL[loan.frequency]} × ${loan.instalments} from ${formatDate(loan.firstDueDate)}`} />,
        <span key="i" className="tabular-nums">{formatNaira(loan.instalmentKobo)}</span>,
        <span key="n">{schedule.nextDue ? `${formatDate(schedule.nextDue.dueDate)} (#${schedule.nextDue.n})` : '—'}</span>,
        <span key="p" className="tabular-nums">
          {schedule.paid} · <span className={schedule.missed > 0 ? 'font-medium text-[#FF5E5E]' : ''}>{schedule.missed}</span>
        </span>,
        <span key="o" className="tabular-nums">{formatNaira(schedule.outstandingPrincipalKobo)}</span>,
        <Badge key="s" tone={st.tone}>
          {st.label}
        </Badge>,
      ],
    };
  });
  const sorted = first(sp.sort) ? applySort(rows, sp) : [...rows].sort((a, b) => Number(a.sortValues?.status ?? 0) - Number(b.sortValues?.status ?? 0) || String(a.sortValues?.next).localeCompare(String(b.sortValues?.next)));
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const missed = items.filter((i) => i.schedule.missed > 0).length;
  const due = items.reduce((n, i) => n + i.schedule.instalments.filter((x) => x.status === 'upcoming' && x.dueDate <= new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)).length, 0);

  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Loans' }]}
        title="Loan repayments"
        description={`${items.length} facilit${items.length === 1 ? 'y' : 'ies'} across the portfolio · ${missed} with a missed instalment · ${due} instalment${due === 1 ? '' : 's'} due in the next 14 days. Repayments are recognised from the register by the lender reference; open a company to see each instalment or to add a facility.`}
      />
      <Container>
        <ListTableCard
          title="Facilities"
          columns={COLUMNS}
          rows={sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
          empty={<EmptyState icon={BanknotesIcon} title="No facilities yet" description={paths.role === 'officer' ? 'Open a company profile and use Add facility under Loan repayments.' : 'The monitoring officer has not registered any facilities.'} />}
          page={page}
          pageCount={pageCount}
          total={sorted.length}
          totalLabel={['facility', 'facilities']}
          hrefForPage={href}
        />
      </Container>
    </>
  );
}
