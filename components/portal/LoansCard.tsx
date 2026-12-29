import Link from 'next/link';
import type { LoanView } from '@/lib/app/contract';
import { Badge, type Tone } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table';
import { FREQUENCY_LABEL, INSTALMENT_STATUS_LABEL, type InstalmentStatus } from '@/lib/domain/loans';
import { formatDate } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import { AddLoanModal } from './LoanForms';

/** One tone per instalment state, total over the union so every page colours them the same way. */
export const STATUS_TONE: Record<InstalmentStatus, Tone> = { paid: 'success', partial: 'warning', missed: 'error', upcoming: 'neutral' };

/**
 * Loan facilities and where each instalment stands: paid, partial, missed or
 * upcoming, the next due date and the estimated outstanding principal. The
 * schedule is derived from the register on every read, so it is always in
 * step with the ledger.
 */
export function LoansCard({ companyId, loans, canEdit, transactionHref }: { companyId: string; loans: LoanView[]; canEdit: boolean; transactionHref: (id: string) => string }) {
  return (
    <Card id="loans">
      <CardHeader
        title="Loan repayments"
        description="Repayment debits are matched by the lender reference or name in the narration, or a loan repayment narration, and allocated to instalments oldest first. An instalment past its grace period with nothing paid raises a Missed loan repayment alert."
        action={canEdit ? <AddLoanModal companyId={companyId} /> : undefined}
      />
      {loans.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-[#7C7C7C]">No facilities registered{canEdit ? '. Add one to monitor its repayments.' : '.'}</p>
      ) : (
        loans.map(({ loan, schedule }) => (
          <div key={loan.id} className="border-t border-[#F1F1F1] first:border-t-0">
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-6 pt-4">
              <span className="text-sm font-medium text-[#292929]">{loan.lender}</span>
              <span className="font-mono text-xs text-[#7C7C7C]">{loan.reference}</span>
              <span className="text-xs text-[#7C7C7C]">
                {FREQUENCY_LABEL[loan.frequency]} × {loan.instalments} of {formatNaira(loan.instalmentKobo)} from {formatDate(loan.firstDueDate)} · {formatNaira(loan.principalKobo)} principal · {loan.graceDays} grace days
              </span>
            </div>
            <dl className="flex flex-wrap gap-x-10 gap-y-2 px-6 py-3">
              <div>
                <dt className="text-xs text-[#7C7C7C]">Next due</dt>
                <dd className="text-sm font-medium tabular-nums text-[#292929]">{schedule.nextDue ? `${formatDate(schedule.nextDue.dueDate)} (#${schedule.nextDue.n})` : 'Fully repaid'}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#7C7C7C]">Outstanding principal (estimate, interest not modelled)</dt>
                <dd className="text-sm font-medium tabular-nums text-[#292929]">{formatNaira(schedule.outstandingPrincipalKobo)}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#7C7C7C]">Instalments</dt>
                <dd className="text-sm tabular-nums text-[#292929]">
                  {schedule.paid} paid · {schedule.partial} partial · <span className={schedule.missed > 0 ? 'font-medium text-[#FF5E5E]' : ''}>{schedule.missed} missed</span>
                </dd>
              </div>
            </dl>
            <Table>
              <THead>
                <tr>
                  <Th>#</Th>
                  <Th>Due date</Th>
                  <Th className="text-right">Amount</Th>
                  <Th className="text-right">Paid</Th>
                  <Th>Status</Th>
                  <Th>Matched transactions</Th>
                </tr>
              </THead>
              <TBody>
                {schedule.instalments.map((x) => (
                  <Tr key={x.n}>
                    <Td className="tabular-nums">{x.n}</Td>
                    <Td className="tabular-nums">{formatDate(x.dueDate)}</Td>
                    <Td className="text-right tabular-nums">{formatNaira(loan.instalmentKobo)}</Td>
                    <Td className="text-right tabular-nums">{x.paidKobo > 0 ? formatNaira(x.paidKobo) : '·'}</Td>
                    <Td>
                      <Badge tone={STATUS_TONE[x.status]}>{INSTALMENT_STATUS_LABEL[x.status]}</Badge>
                    </Td>
                    <Td>
                      {x.refs.length === 0 ? (
                        <span className="text-[#BDBDBD]">None</span>
                      ) : (
                        x.refs.map((id, i) => (
                          <Link key={id} href={transactionHref(id)} className="mr-2 text-brand-700 hover:underline">
                            Payment {i + 1}
                          </Link>
                        ))
                      )}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </div>
        ))
      )}
    </Card>
  );
}
