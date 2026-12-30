import { describe, expect, it } from 'vitest';
import { categorise } from '@/lib/domain/categorise';
import { addPeriods, isRepaymentOf, loanSchedule } from '@/lib/domain/loans';
import { evaluateRules, repaymentMissed } from '@/lib/domain/rules';
import { runLedger } from '@/lib/domain/ledger';
import type { BankAccount, Company, LoanFacility, Transaction } from '@/lib/domain/types';

const loan: LoanFacility = {
  id: 'loan-1',
  companyId: 'co-alpha',
  lender: 'Ark Capital',
  reference: 'ARKWC-ALPHA',
  principalKobo: 600_000_000,
  instalmentKobo: 150_000_000,
  frequency: 'monthly',
  firstDueDate: '2026-12-28',
  instalments: 4,
  graceDays: 3,
  createdAt: '2026-12-01T00:00:00.000Z',
};

const debit = (id: string, occurredAt: string, amountKobo: number, description: string, counterparty: string | null = null): Transaction => ({
  id,
  companyId: 'co-alpha',
  accountId: 'acct-1',
  bank: 'bank_a',
  accountSuffix: '1234',
  reference: id.toUpperCase(),
  direction: 'debit',
  amountKobo,
  occurredAt,
  description,
  counterparty,
  reportedBalanceKobo: null,
  sourceEmailId: 'e',
  importRunId: 'r',
  postedAt: occurredAt,
});

describe('addPeriods', () => {
  it('steps months and clamps to the month end', () => {
    expect(addPeriods('2026-12-31', 'monthly', 1)).toBe('2027-01-31');
    expect(addPeriods('2026-12-31', 'monthly', 2)).toBe('2027-02-28');
    expect(addPeriods('2027-01-31', 'monthly', 3)).toBe('2027-04-30');
    expect(addPeriods('2026-12-28', 'quarterly', 1)).toBe('2027-03-28');
    expect(addPeriods('2026-12-28', 'weekly', 2)).toBe('2027-01-11');
  });
});

describe('loan repayment categorisation', () => {
  it('categorises repayment narrations ahead of services and bank fees', () => {
    expect(categorise('Loan repayment to Ark Capital', 'debit')).toBe('loan_repayment');
    expect(categorise('Monthly loan servicing charge', 'debit')).toBe('loan_repayment');
    expect(categorise('Transfer to Bank and operational fees', 'debit')).toBe('bank_fees');
    expect(categorise('Contractor services', 'debit')).toBe('services');
  });

  it('never labels an inbound credit a loan repayment (a disbursement arrives, it does not repay)', () => {
    expect(categorise('Loan disbursement from Ark Capital', 'credit')).not.toBe('loan_repayment');
    expect(categorise('Loan drawdown', 'credit')).not.toBe('loan_repayment');
  });
});

describe('isRepaymentOf', () => {
  it('matches the reference case-insensitively in narration or counterparty', () => {
    expect(isRepaymentOf(loan, debit('t1', '2026-12-28T10:00:00Z', 150_000_000, 'Instalment arkwc-alpha Dec'))).toBe(true);
    expect(isRepaymentOf(loan, debit('t2', '2026-12-28T10:00:00Z', 150_000_000, 'December instalment', 'ARKWC-ALPHA'))).toBe(true);
  });

  it('matches the lender name case-insensitively in the counterparty when the narration is about the loan', () => {
    expect(isRepaymentOf(loan, debit('t1', '2026-12-28T10:00:00Z', 150_000_000, 'Facility instalment Dec', 'ARK CAPITAL'))).toBe(true);
  });

  it('does not treat every payment to the lender as a repayment', () => {
    expect(isRepaymentOf(loan, debit('t1', '2026-12-28T10:00:00Z', 2_500_000, 'Transfer to Ark Capital, arrangement fee'))).toBe(false);
    expect(isRepaymentOf(loan, debit('t2', '2026-12-28T10:00:00Z', 150_000_000, 'Advisory retainer', 'Ark Capital'))).toBe(false);
  });

  it('matches a loan-repayment narration with neither reference nor lender', () => {
    expect(isRepaymentOf(loan, debit('t1', '2026-12-28T10:00:00Z', 150_000_000, 'Loan repayment Dec'))).toBe(true);
  });

  it('never matches credits or unrelated debits', () => {
    expect(isRepaymentOf(loan, { ...debit('t1', '2026-12-28T10:00:00Z', 150_000_000, 'Loan repayment ARKWC-ALPHA'), direction: 'credit' })).toBe(false);
    expect(isRepaymentOf(loan, debit('t2', '2026-12-28T10:00:00Z', 150_000_000, 'Transfer to Fuel supplier'))).toBe(false);
  });
});

describe('loanSchedule', () => {
  it('marks instalments paid, partial, missed or upcoming as of the given date', () => {
    const txns = [
      debit('t1', '2026-12-27T10:00:00Z', 150_000_000, 'ARKWC-ALPHA instalment 1'),
      debit('t2', '2027-01-29T10:00:00Z', 90_000_000, 'ARKWC-ALPHA instalment 2 part payment'),
    ];
    const s = loanSchedule(loan, txns, '2027-03-05');
    expect(s.instalments.map((x) => [x.dueDate, x.status])).toEqual([
      ['2026-12-28', 'paid'],
      ['2027-01-28', 'partial'],
      ['2027-02-28', 'missed'],
      ['2027-03-28', 'upcoming'],
    ]);
    expect(s.instalments[0].refs).toEqual(['t1']);
    expect(s.instalments[1].paidKobo).toBe(90_000_000);
    expect(s.instalments[1].refs).toEqual(['t2']);
    expect(s.paid).toBe(1);
    expect(s.partial).toBe(1);
    expect(s.missed).toBe(1);
    expect(s.nextDue?.n).toBe(2);
    expect(s.totalPaidKobo).toBe(240_000_000);
    expect(s.outstandingPrincipalKobo).toBe(360_000_000);
  });

  it('counts an instalment as missed only after the grace period', () => {
    expect(loanSchedule(loan, [], '2026-12-31').instalments[0].status).toBe('upcoming');
    expect(loanSchedule(loan, [], '2027-01-01').instalments[0].status).toBe('missed');
  });

  it('allocates repayments to the earliest unpaid instalments in date order', () => {
    const txns = [
      debit('t2', '2027-01-29T10:00:00Z', 150_000_000, 'ARKWC-ALPHA Jan'),
      debit('t1', '2026-12-27T10:00:00Z', 150_000_000, 'ARKWC-ALPHA Dec'),
    ];
    const s = loanSchedule(loan, txns, '2027-02-05');
    expect(s.instalments[0]).toMatchObject({ status: 'paid', refs: ['t1'] });
    expect(s.instalments[1]).toMatchObject({ status: 'paid', refs: ['t2'] });
  });

  it('spills an overpayment into the next instalment', () => {
    const s = loanSchedule(loan, [debit('t1', '2026-12-27T10:00:00Z', 200_000_000, 'ARKWC-ALPHA Dec plus extra')], '2027-01-10');
    expect(s.instalments[0]).toMatchObject({ status: 'paid', paidKobo: 150_000_000, refs: ['t1'] });
    expect(s.instalments[1]).toMatchObject({ status: 'partial', paidKobo: 50_000_000, refs: ['t1'] });
    expect(s.totalPaidKobo).toBe(200_000_000);
  });

  it('floors the outstanding principal estimate at zero', () => {
    const txns = [debit('t1', '2026-12-27T10:00:00Z', 700_000_000, 'ARKWC-ALPHA early settlement')];
    expect(loanSchedule(loan, txns, '2027-01-10').outstandingPrincipalKobo).toBe(0);
  });

  it('is deterministic for a fixed asOf', () => {
    const txns = [debit('t1', '2026-12-27T10:00:00Z', 150_000_000, 'ARKWC-ALPHA Dec')];
    expect(loanSchedule(loan, txns, '2027-02-05')).toEqual(loanSchedule(loan, txns, '2027-02-05'));
  });
});

describe('two facilities of one company', () => {
  const second: LoanFacility = { ...loan, id: 'loan-2', lender: 'Beta Lenders', reference: 'BETAWC-ALPHA', firstDueDate: '2027-01-10' };
  const both = [loan, second];

  it('allocates a referenced debit to its own facility only, never to both', () => {
    const txns = [debit('t1', '2026-12-27T10:00:00Z', 150_000_000, 'Loan repayment ARKWC-ALPHA Dec')];
    const a = loanSchedule(loan, txns, '2027-01-20', both);
    const b = loanSchedule(second, txns, '2027-01-20', both);
    expect(a.instalments[0]).toMatchObject({ status: 'paid', refs: ['t1'] });
    expect(a.totalPaidKobo).toBe(150_000_000);
    expect(b.totalPaidKobo).toBe(0);
    expect(b.instalments[0].status).toBe('missed');
  });

  it('ignores a generic loan-repayment narration when it could pay either facility', () => {
    const txns = [debit('t1', '2026-12-27T10:00:00Z', 150_000_000, 'Loan repayment Dec')];
    expect(loanSchedule(loan, txns, '2027-01-20', both).totalPaidKobo).toBe(0);
    expect(loanSchedule(second, txns, '2027-01-20', both).totalPaidKobo).toBe(0);
    // With a single facility the generic narration still counts, as before.
    expect(loanSchedule(loan, txns, '2027-01-20').totalPaidKobo).toBe(150_000_000);
  });

  it('sends a lender-named debit shared by two facilities to the one due first, deterministically', () => {
    const sibling: LoanFacility = { ...loan, id: 'loan-3', reference: 'ARKWC-2', firstDueDate: '2027-02-15' };
    const txns = [debit('t1', '2026-12-27T10:00:00Z', 150_000_000, 'Instalment Dec', 'Ark Capital')];
    expect(loanSchedule(loan, txns, '2027-01-20', [loan, sibling]).totalPaidKobo).toBe(150_000_000);
    expect(loanSchedule(sibling, txns, '2027-01-20', [sibling, loan]).totalPaidKobo).toBe(0);
  });

  it('raises separate repayment_missed alerts when both fall due on the same date', () => {
    const twin: LoanFacility = { ...loan, id: 'loan-2', lender: 'Beta Lenders', reference: 'BETAWC-ALPHA' };
    const company: Company = { id: 'co-alpha', name: 'Alpha', sector: 's', liquidityFloorKobo: 0, largeTransferThresholdKobo: 10_000_000_000, ruleSettings: null };
    const account: BankAccount = { id: 'acct-1', companyId: 'co-alpha', bank: 'bank_a', accountSuffix: '1234', openingBalanceKobo: 1_000_000_000, openingDate: '2026-12-01' };
    const out = repaymentMissed({ company, accounts: [{ account, entries: runLedger(account, []) }], loans: [loan, twin] }, '2027-01-15');
    expect(out.map((c) => c.fingerprint)).toEqual(['repayment_missed:co-alpha:loan-1:2026-12-28', 'repayment_missed:co-alpha:loan-2:2026-12-28']);
    // Paying one facility clears only its own candidate.
    const paid = [debit('t1', '2026-12-28T10:00:00Z', 150_000_000, 'Loan repayment ARKWC-ALPHA Dec')];
    const after = repaymentMissed({ company, accounts: [{ account, entries: runLedger(account, paid) }], loans: [loan, twin] }, '2027-01-15');
    expect(after.map((c) => c.fingerprint)).toEqual(['repayment_missed:co-alpha:loan-2:2026-12-28']);
  });
});

describe('repaymentMissed rule', () => {
  const company: Company = { id: 'co-alpha', name: 'Alpha', sector: 's', liquidityFloorKobo: 0, largeTransferThresholdKobo: 10_000_000_000, ruleSettings: null };
  const account: BankAccount = { id: 'acct-1', companyId: 'co-alpha', bank: 'bank_a', accountSuffix: '1234', openingBalanceKobo: 1_000_000_000, openingDate: '2026-12-01' };
  const ledgerOf = (txns: Transaction[], loans: LoanFacility[] = [loan]) => ({ company, accounts: [{ account, entries: runLedger(account, txns) }], loans });

  it('raises per missed instalment with stable fingerprints and escalates on the second consecutive miss', () => {
    const ledger = ledgerOf([debit('t9', '2027-01-05T10:00:00Z', 1_000_000, 'Transfer to Fuel supplier')]);
    const out = repaymentMissed(ledger, '2027-02-15');
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ rule: 'repayment_missed', severity: 'medium', fingerprint: 'repayment_missed:co-alpha:loan-1:2026-12-28', companyId: 'co-alpha' });
    expect(out[1]).toMatchObject({ rule: 'repayment_missed', severity: 'high', fingerprint: 'repayment_missed:co-alpha:loan-1:2027-01-28' });
    expect(out[0].data).toMatchObject({ dueDate: '2026-12-28', consecutiveMissed: 1, graceDays: 3, asOf: '2027-02-15' });
    expect(out[1].data).toMatchObject({ dueDate: '2027-01-28', consecutiveMissed: 2 });
    expect(repaymentMissed(ledger, '2027-02-15')).toEqual(out);
  });

  it('removes the candidate once a matching repayment is posted', () => {
    const paid = [debit('t1', '2026-12-28T10:00:00Z', 150_000_000, 'ARKWC-ALPHA Dec')];
    const out = repaymentMissed(ledgerOf(paid), '2027-02-15');
    expect(out.map((c) => c.fingerprint)).toEqual(['repayment_missed:co-alpha:loan-1:2027-01-28']);
    expect(out[0].severity).toBe('medium');
  });

  it('is silent with no loans, nothing due, or no asOf passed to evaluateRules', () => {
    expect(repaymentMissed({ company, accounts: ledgerOf([]).accounts }, '2027-02-15')).toEqual([]);
    expect(repaymentMissed(ledgerOf([], []), '2027-02-15')).toEqual([]);
    expect(repaymentMissed(ledgerOf([]), '2026-12-20')).toEqual([]);
    const ledger = ledgerOf([]);
    expect(evaluateRules(ledger).filter((c) => c.rule === 'repayment_missed')).toEqual([]);
    expect(evaluateRules(ledger, undefined, '2027-02-15').filter((c) => c.rule === 'repayment_missed')).toHaveLength(2);
  });
});
