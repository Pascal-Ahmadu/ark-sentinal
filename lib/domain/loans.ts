/**
 * Loan-repayment monitoring. A facility has a fixed instalment on a fixed
 * cadence; repayments are recognised from the register by the lender's
 * reference or name in the narration, or a loan-repayment narration. Each
 * debit funds at most one facility (reference beats lender name beats a
 * generic narration) and is allocated to instalments oldest first, so part
 * payments show as partial.
 * Everything here is pure: the schedule is recomputed from the facility and
 * the posted debits on every read with an asOf date the caller supplies
 * (never a clock), so it can never drift from the ledger.
 */

import { categorise } from './categorise';
import type { Kobo, LoanFacility, LoanFrequency, Transaction } from './types';

export type InstalmentStatus = 'paid' | 'partial' | 'missed' | 'upcoming';

export interface LoanInstalment {
  /** 1-based instalment number. */
  n: number;
  /** YYYY-MM-DD in WAT. */
  dueDate: string;
  status: InstalmentStatus;
  /** Amount allocated to this instalment from matched repayment debits. */
  paidKobo: Kobo;
  /** Ids of the matched transactions that funded this instalment. */
  refs: string[];
}

export interface LoanSchedule {
  loan: LoanFacility;
  instalments: LoanInstalment[];
  paid: number;
  partial: number;
  missed: number;
  /** The first instalment that is not fully paid, if any. */
  nextDue: LoanInstalment | null;
  /** Sum of all matched repayment debits. */
  totalPaidKobo: Kobo;
  /** Principal minus matched repayments, floored at 0. An estimate: interest is not modelled. */
  outstandingPrincipalKobo: Kobo;
}

/** Adds `n` cadence steps to a YYYY-MM-DD date; month steps clamp to the last day of the month. */
export function addPeriods(date: string, frequency: LoanFrequency, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  if (frequency === 'weekly') {
    const t = Date.UTC(y, m - 1, d + 7 * n);
    return new Date(t).toISOString().slice(0, 10);
  }
  const months = frequency === 'monthly' ? n : 3 * n;
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

const addDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/**
 * How strongly a debit points at this loan: 2 when the narration or
 * counterparty carries the lender's reference, 1 when it carries the lender's
 * name together with loan wording (loan, repayment, instalment, facility), 0
 * when only the narration categorises as a loan repayment, -1 when it is no
 * repayment of this loan at all. A lender's name alone is not enough: a
 * lender is also a counterparty for fees and other payments, and those must
 * never be allocated to an instalment. All matching is case-insensitive.
 */
const LOAN_WORDING = /\b(loan|repay|repayment|instal|facility)/;
function matchTier(loan: Pick<LoanFacility, 'reference' | 'lender'>, t: Pick<Transaction, 'direction' | 'description' | 'counterparty'>): -1 | 0 | 1 | 2 {
  if (t.direction !== 'debit') return -1;
  const haystack = `${t.description} ${t.counterparty ?? ''}`.toLowerCase();
  const reference = loan.reference.trim().toLowerCase();
  const lender = loan.lender.trim().toLowerCase();
  if (reference && haystack.includes(reference)) return 2;
  if (lender && haystack.includes(lender) && LOAN_WORDING.test(haystack)) return 1;
  return categorise(t.description, 'debit') === 'loan_repayment' ? 0 : -1;
}

/**
 * True when a debit's narration or counterparty carries the lender's
 * reference, or the lender's name with loan wording (case-insensitive), or
 * the narration categorises as a loan repayment. Looks at one loan in isolation: use `matchRepayments` when
 * the company holds several facilities, so a debit funds at most one of them.
 */
export function isRepaymentOf(loan: Pick<LoanFacility, 'reference' | 'lender'>, t: Pick<Transaction, 'direction' | 'description' | 'counterparty'>): boolean {
  return matchTier(loan, t) >= 0;
}

/**
 * Allocates each debit to at most one facility, so the same money can never
 * fund two schedules. The reference is the strongest signal, then the
 * lender's name; a generic loan-repayment narration that names no facility
 * counts only when the company holds exactly one, because with two or more
 * there is no telling which it pays. A tie (two facilities of one lender,
 * named without a reference) goes to the facility with the earliest first
 * due date, then the lowest id, so the result is deterministic.
 */
export function matchRepayments(loans: LoanFacility[], transactions: Transaction[]): Map<string, Transaction[]> {
  const out = new Map<string, Transaction[]>(loans.map((l) => [l.id, []]));
  const order = [...loans].sort((a, b) => a.firstDueDate.localeCompare(b.firstDueDate) || a.id.localeCompare(b.id));
  for (const t of transactions) {
    let best: LoanFacility | null = null;
    let bestTier = loans.length === 1 ? -1 : 0; // the generic tier (0) only clears the bar for a single facility
    for (const loan of order) {
      if (t.companyId !== loan.companyId) continue;
      const tier = matchTier(loan, t);
      if (tier > bestTier) {
        best = loan;
        bestTier = tier;
      }
    }
    if (best) out.get(best.id)!.push(t);
  }
  return out;
}

/**
 * Builds the schedule as of `asOf` (YYYY-MM-DD, supplied by the caller and
 * never read from a clock here). Matching debits are allocated exclusively
 * among `companyLoans` (pass every facility of the company; it defaults to
 * this loan alone), then sorted by date then reference and allocated to the
 * earliest instalment that is not yet fully paid; a debit larger than the gap
 * spills into the next instalment. An instalment is paid when its allocation
 * reaches the contractual amount, partial when something but not everything
 * arrived, missed when nothing arrived and the grace period has passed,
 * upcoming otherwise. All money is integer kobo.
 */
export function loanSchedule(loan: LoanFacility, transactions: Transaction[], asOf: string, companyLoans: LoanFacility[] = [loan]): LoanSchedule {
  const siblings = companyLoans.some((l) => l.id === loan.id) ? companyLoans : [...companyLoans, loan];
  const repayments = (matchRepayments(siblings, transactions).get(loan.id) ?? []).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.reference.localeCompare(b.reference));
  const instalments: LoanInstalment[] = [];
  for (let i = 0; i < loan.instalments; i++) {
    instalments.push({ n: i + 1, dueDate: addPeriods(loan.firstDueDate, loan.frequency, i), status: 'upcoming', paidKobo: 0, refs: [] });
  }
  let totalPaidKobo = 0;
  let cursor = 0;
  for (const t of repayments) {
    totalPaidKobo += t.amountKobo;
    let remaining = t.amountKobo;
    while (remaining > 0 && cursor < instalments.length) {
      const entry = instalments[cursor];
      const applied = Math.min(loan.instalmentKobo - entry.paidKobo, remaining);
      if (applied > 0) {
        entry.paidKobo += applied;
        entry.refs.push(t.id);
        remaining -= applied;
      }
      if (entry.paidKobo >= loan.instalmentKobo) cursor++;
      else break;
    }
  }
  for (const entry of instalments) {
    entry.status = entry.paidKobo >= loan.instalmentKobo ? 'paid' : entry.paidKobo > 0 ? 'partial' : addDays(entry.dueDate, loan.graceDays) < asOf ? 'missed' : 'upcoming';
  }
  return {
    loan,
    instalments,
    paid: instalments.filter((x) => x.status === 'paid').length,
    partial: instalments.filter((x) => x.status === 'partial').length,
    missed: instalments.filter((x) => x.status === 'missed').length,
    nextDue: instalments.find((x) => x.status !== 'paid') ?? null,
    totalPaidKobo,
    outstandingPrincipalKobo: Math.max(0, loan.principalKobo - totalPaidKobo),
  };
}

export const FREQUENCY_LABEL: Record<LoanFrequency, string> = { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly' };

export const INSTALMENT_STATUS_LABEL: Record<InstalmentStatus, string> = { paid: 'Paid', partial: 'Partial', missed: 'Missed', upcoming: 'Upcoming' };
