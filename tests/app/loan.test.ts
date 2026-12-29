/**
 * Loan-repayment monitoring through the application layer: registering a
 * facility is officer-only and audited, instalments past their grace period
 * raise repayment_missed alerts at once (judged against the injected clock,
 * NOW = 2027-01-02), the company view carries the derived schedule, and a
 * later matched repayment auto-resolves the alert through the existing
 * live-fingerprint sweep.
 */

import { describe, expect, it } from 'vitest';
import { AccessDeniedError, SYSTEM_SESSION } from '@/lib/app/contract';
import { createTestApp, OFFICER, PORTFOLIO, readData } from '../support/fixtures';

const FACILITY = {
  companyId: 'co-alpha',
  lender: 'Ark Capital',
  reference: 'ARKBR-ALPHA',
  principalKobo: 600_000_000,
  instalmentKobo: 150_000_000,
  frequency: 'monthly' as const,
  firstDueDate: '2026-12-20',
  instalments: 4,
  graceDays: 3,
};

describe('loan-repayment monitoring', () => {
  it('registers a facility as officer, audits it, and raises the missed alert immediately', async () => {
    const { app, store } = await createTestApp();
    const loan = await app.addLoan(OFFICER, FACILITY);
    expect(loan.id).toBeTruthy();

    const audit = await store.auditLog.where({ action: 'loan.created' });
    expect(audit).toHaveLength(1);
    expect(audit[0].details).toMatchObject({ companyId: 'co-alpha', reference: 'ARKBR-ALPHA' });

    // 2026-12-20 + 3 grace days passed before NOW (2027-01-02), with no repayment in the (empty) register.
    const alerts = await app.listAlerts(OFFICER, { companyId: 'co-alpha', rule: 'repayment_missed' });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ severity: 'medium', status: 'open', fingerprint: `repayment_missed:co-alpha:${loan.id}:2026-12-20` });

    const view = await app.getCompany(OFFICER, 'co-alpha');
    const mine = view.loans.find((l) => l.loan.id === loan.id)!;
    expect(mine.schedule.instalments[0]).toMatchObject({ dueDate: '2026-12-20', status: 'missed', paidKobo: 0 });
    expect(mine.schedule.outstandingPrincipalKobo).toBe(600_000_000);
  });

  it('re-running the rules never duplicates the alert, and a posted repayment auto-resolves it', async () => {
    const { app, store } = await createTestApp();
    await app.addLoan(OFFICER, FACILITY);
    await app.importNotifications(OFFICER, { fileName: 'transaction_alerts_raw.csv', content: readData('transaction_alerts_raw.csv') });
    const open = await app.listAlerts(OFFICER, { companyId: 'co-alpha', rule: 'repayment_missed', status: 'open' });
    expect(open).toHaveLength(1);

    // A matching repayment debit covers the instalment; the next rule pass resolves the alert.
    const account = (await store.accounts.where({ companyId: 'co-alpha' }))[0];
    await store.transactions.insert({
      id: 'txn-loan-test',
      companyId: 'co-alpha',
      accountId: account.id,
      bank: account.bank,
      accountSuffix: account.accountSuffix,
      reference: 'LRTEST1',
      direction: 'debit',
      amountKobo: 150_000_000,
      occurredAt: '2026-12-20T09:00:00.000Z',
      description: 'Loan repayment ARKBR-ALPHA December instalment',
      counterparty: 'Ark Capital',
      reportedBalanceKobo: null,
      sourceEmailId: 'e-test',
      importRunId: 'r-test',
      postedAt: '2026-12-20T09:05:00.000Z',
    });
    await app.runRiskCheck(SYSTEM_SESSION);
    const after = await app.listAlerts(OFFICER, { companyId: 'co-alpha', rule: 'repayment_missed' });
    expect(after).toHaveLength(1);
    expect(after[0].status).toBe('resolved');

    const view = await app.getCompany(OFFICER, 'co-alpha');
    const mine = view.loans.find((l) => l.loan.reference === 'ARKBR-ALPHA')!;
    expect(mine.schedule.instalments[0]).toMatchObject({ status: 'paid', refs: ['txn-loan-test'] });
  });

  it('turns schedule rows paid and partial when the synthetic repayment sample is imported', async () => {
    const { app } = await createTestApp();
    // The same facility the deployment seeds (scripts/seed.ts): ARKWC-ALPHA, ₦1,500,000 monthly from 2027-01-15.
    await app.addLoan(OFFICER, { companyId: 'co-alpha', lender: 'Ark Capital', reference: 'ARKWC-ALPHA', principalKobo: 1_800_000_000, instalmentKobo: 150_000_000, frequency: 'monthly', firstDueDate: '2027-01-15', instalments: 12, graceDays: 5 });
    const run = await app.importNotifications(OFFICER, { fileName: 'loan-repayments.csv', content: readData('samples/loan-repayments.csv') });
    expect(run.run).toMatchObject({ posted: 2, duplicates: 0, setAside: 0 });

    const view = await app.getCompany(OFFICER, 'co-alpha');
    const mine = view.loans.find((l) => l.loan.reference === 'ARKWC-ALPHA')!;
    expect(mine.schedule.instalments[0]).toMatchObject({ status: 'paid', paidKobo: 150_000_000 });
    expect(mine.schedule.instalments[1]).toMatchObject({ status: 'partial', paidKobo: 70_000_000 });
    expect(mine.schedule.outstandingPrincipalKobo).toBe(1_580_000_000);
  });

  it('refuses a manager', async () => {
    const { app } = await createTestApp();
    await expect(app.addLoan(PORTFOLIO, FACILITY)).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
