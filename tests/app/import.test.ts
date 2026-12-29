/**
 * End-to-end through the application layer on an in-memory store: the
 * supplied export must reproduce the oracle figures exactly, re-imports must
 * change nothing, and an additional notification must move exactly one
 * balance by exactly its amount.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { AccessDeniedError, ValidationError, type ImportReport, type MonitoringApp } from '@/lib/app/contract';
import type { Store } from '@/lib/app/ports';
import { runLedger } from '@/lib/domain/ledger';
import { ALPHA_FINANCE, createTestApp, EXPECTED, OFFICER, PORTFOLIO, readData } from '../support/fixtures';

describe('importing the supplied export', () => {
  let app: MonitoringApp;
  let store: Store;
  let report: ImportReport;

  beforeAll(async () => {
    ({ app, store } = await createTestApp());
    report = await app.importNotifications(OFFICER, { fileName: 'transaction_alerts_raw.csv', content: readData('transaction_alerts_raw.csv') });
  });

  it('accounts for every email: posted + duplicates + set aside = 200', () => {
    expect(report.run).toMatchObject({ status: 'completed', emailsRead: EXPECTED.emails, posted: EXPECTED.posted, duplicates: EXPECTED.duplicates, setAside: EXPECTED.setAside });
    expect(report.run.posted + report.run.duplicates + report.run.setAside).toBe(EXPECTED.emails);
  });

  it('skips exactly the eleven resends and forwards', () => {
    const dupes = report.exceptions.filter((e) => e.exception.reason === 'duplicate').map((e) => e.exception.reference);
    expect(dupes.sort()).toEqual([...EXPECTED.duplicateRefs].sort());
    for (const e of report.exceptions.filter((e) => e.exception.reason === 'duplicate')) expect(e.exception.duplicateOfTransactionId).toBeTruthy();
  });

  it('sets the seven exceptions aside with the right reasons', () => {
    const reasons = report.exceptions
      .filter((e) => e.exception.reason !== 'duplicate')
      .map((e) => [e.exception.reference, e.exception.reason] as const)
      .sort();
    expect(reasons).toEqual(
      [
        [null, 'not_a_transaction'],
        [null, 'not_a_transaction'],
        ['HBINCOMPLETE', 'unreadable_amount'],
        ['HBUNMAPPED', 'unknown_account'],
        ['TXNFAILED', 'failed_attempt'],
        ['TXNINCOMPLETE', 'unreadable_amount'],
        ['TXNUNKNOWN', 'unknown_account'],
      ].sort(),
    );
  });

  it('reproduces the per-account reconciliation', async () => {
    const alpha = await app.getCompany(OFFICER, 'co-alpha');
    const horizon = await app.getCompany(OFFICER, 'co-horizon');
    expect(alpha.flows).toMatchObject({ credits: EXPECTED.alpha.credits, debits: EXPECTED.alpha.debits, inflowsKobo: EXPECTED.alpha.inflows, outflowsKobo: EXPECTED.alpha.outflows });
    expect(alpha.estimatedBalanceKobo).toBe(EXPECTED.alpha.closing);
    expect(horizon.flows).toMatchObject({ credits: EXPECTED.horizon.credits, debits: EXPECTED.horizon.debits, inflowsKobo: EXPECTED.horizon.inflows, outflowsKobo: EXPECTED.horizon.outflows });
    expect(horizon.estimatedBalanceKobo).toBe(EXPECTED.horizon.closing);
  });

  it('matches every balance the banks reported, with zero mismatches', async () => {
    const alpha = await app.getCompany(OFFICER, 'co-alpha');
    const horizon = await app.getCompany(OFFICER, 'co-horizon');
    expect(alpha.accounts[0].position).toMatchObject({ reportedCount: EXPECTED.alpha.reported, mismatchCount: 0 });
    expect(horizon.accounts[0].position).toMatchObject({ reportedCount: EXPECTED.horizon.reported, mismatchCount: 0 });
  });

  it('orders equal timestamps by reference so the running balance never diverges', async () => {
    const account = (await store.accounts.get('acct-horizon-b-5678'))!;
    const entries = runLedger(account, await store.transactions.where({ accountId: account.id }));
    const sameTime = entries.filter((e, i) => i > 0 && entries[i - 1].transaction.occurredAt === e.transaction.occurredAt);
    expect(sameTime.length).toBeGreaterThan(0);
    expect(entries.every((e) => !e.mismatch)).toBe(true);
  });

  it('raises the eight large-transfer alerts and no others of that rule', async () => {
    const alerts = await app.listAlerts(OFFICER, { rule: 'large_outgoing_transfer' });
    expect(alerts.map((a) => a.data.reference).sort()).toEqual([...EXPECTED.largeTransferRefs].sort());
    for (const a of alerts) expect(a.transactionIds).toHaveLength(1);
  });

  it('counts 22 low-liquidity episodes for Alpha and none for Horizon', async () => {
    expect(await app.listAlerts(OFFICER, { companyId: 'co-alpha', rule: 'low_liquidity' })).toHaveLength(EXPECTED.alpha.lowLiquidityEpisodes);
    expect(await app.listAlerts(OFFICER, { companyId: 'co-horizon', rule: 'low_liquidity' })).toHaveLength(EXPECTED.horizon.lowLiquidityEpisodes);
  });

  it('never lets the failed ₦7.5m debit touch a balance or raise an alert', async () => {
    expect((await store.transactions.all()).some((t) => t.reference === 'TXNFAILED')).toBe(false);
    expect((await store.alerts.all()).some((a) => a.data.reference === 'TXNFAILED')).toBe(false);
  });

  it('keeps every posted transaction traceable to its stored email', async () => {
    for (const t of await store.transactions.all()) {
      const email = await store.emails.get(t.sourceEmailId);
      expect(email?.bodyText).toContain(t.reference);
    }
  });

  it('is idempotent: importing the same file again posts nothing and moves no balance', async () => {
    const before = await app.getCompany(OFFICER, 'co-alpha');
    const storedEmails = (await store.emails.all()).length;
    // Five emails in the export are byte-identical repeats, so fewer than 200 distinct emails are stored.
    expect(storedEmails).toBe(195);
    const again = await app.importNotifications(OFFICER, { fileName: 'transaction_alerts.mbox', content: readData('transaction_alerts.mbox') });
    expect(again.run).toMatchObject({ posted: 0, duplicates: EXPECTED.posted + EXPECTED.duplicates, setAside: EXPECTED.setAside });
    expect((await app.getCompany(OFFICER, 'co-alpha')).estimatedBalanceKobo).toBe(before.estimatedBalanceKobo);
    expect(again.alertsRaised).toBe(0);
    // Stored emails were reused, not duplicated.
    expect(await store.emails.all()).toHaveLength(storedEmails);
  });

  it('posts an additional notification and moves exactly that balance by exactly that amount', async () => {
    const before = await app.getCompany(OFFICER, 'co-alpha');
    const horizonBefore = await app.getCompany(OFFICER, 'co-horizon');
    const extra = [
      'Message-ID,From,To,Date,Subject,Content-Type,Body',
      '<txn900@synthetic.example>,Bank A Alerts <alerts@bank-a.example>,portfolio-alerts@bas-finance.example,"Sat, 02 Jan 2027 10:02:00 +0100",Bank A Credit Alert - Acct *1234,text/plain,"Dear Customer,',
      'Account: ******1234',
      'Transaction Type: CREDIT',
      'Amount: NGN 1,000,000.00',
      'Transaction Date: 02-Jan-2027 10:00 WAT',
      'Narration: Transfer from Export settlement',
      'Reference: TXN900',
      '"',
    ].join('\n');
    const r = await app.importNotifications(OFFICER, { fileName: 'extra.csv', content: extra });
    expect(r.run).toMatchObject({ emailsRead: 1, posted: 1, duplicates: 0, setAside: 0 });
    expect((await app.getCompany(OFFICER, 'co-alpha')).estimatedBalanceKobo).toBe(before.estimatedBalanceKobo + 100_000_000);
    expect((await app.getCompany(OFFICER, 'co-horizon')).estimatedBalanceKobo).toBe(horizonBefore.estimatedBalanceKobo);
  });

  it('refuses files that are not an export', async () => {
    await expect(app.importNotifications(OFFICER, { fileName: 'notes.txt', content: 'hello' })).rejects.toBeInstanceOf(ValidationError);
    await expect(app.importNotifications(OFFICER, { fileName: 'x.csv', content: 'a,b\n1,2\n' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('only officers may import; investees see only their own company', async () => {
    await expect(app.importNotifications(PORTFOLIO, { fileName: 'x.csv', content: 'x' })).rejects.toBeInstanceOf(AccessDeniedError);
    const mine = await app.listCompanies(ALPHA_FINANCE);
    expect(mine.map((c) => c.company.id)).toEqual(['co-alpha']);
    expect(await app.listTransactions(ALPHA_FINANCE, { companyId: 'co-horizon' })).toEqual([]);
    await expect(app.getCompany(ALPHA_FINANCE, 'co-horizon')).rejects.toThrow(/not found/);
  });

  it('records the import and the alerts in the audit log', async () => {
    const actions = (await app.listAuditLog(OFFICER, 1000)).map((e) => e.action);
    expect(actions).toContain('import.completed');
    expect(actions.filter((a) => a === 'alert.raised').length).toBeGreaterThanOrEqual(EXPECTED.largeTransferRefs.length + EXPECTED.alpha.lowLiquidityEpisodes);
  });
});

describe('alert review', () => {
  it('acknowledges, records observations, resolves with a note and reopens, each audited', async () => {
    const { app } = await createTestApp();
    await app.importNotifications(OFFICER, { fileName: 'transaction_alerts_raw.csv', content: readData('transaction_alerts_raw.csv') });
    const [alert] = await app.listAlerts(OFFICER, { rule: 'large_outgoing_transfer' });

    expect((await app.acknowledgeAlert(OFFICER, alert.id)).status).toBe('acknowledged');
    await expect(app.acknowledgeAlert(OFFICER, alert.id)).rejects.toThrow(/open alert/);
    await app.addObservation(OFFICER, alert.id, 'Called the finance contact; supplier invoice matches.');
    await expect(app.addObservation(OFFICER, alert.id, 'x')).rejects.toBeInstanceOf(ValidationError);

    const resolved = await app.resolveAlert(OFFICER, alert.id, 'Invoice verified against the contract.');
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolutionNote).toBe('Invoice verified against the contract.');

    const view = await app.getAlert(OFFICER, alert.id);
    expect(view.observations.map((o) => o.text)).toEqual(['Called the finance contact; supplier invoice matches.', 'Resolved: Invoice verified against the contract.']);
    expect(view.transactions).toHaveLength(1);

    expect((await app.reopenAlert(OFFICER, alert.id)).status).toBe('open');
    await expect(app.resolveAlert(PORTFOLIO, alert.id, 'nope')).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it('re-evaluates alerts when a threshold changes and never raises the same trigger twice', async () => {
    const { app } = await createTestApp();
    await app.importNotifications(OFFICER, { fileName: 'transaction_alerts_raw.csv', content: readData('transaction_alerts_raw.csv') });
    expect(await app.listAlerts(OFFICER, { companyId: 'co-alpha', rule: 'large_outgoing_transfer', status: 'open' })).toHaveLength(4);

    // Raising the threshold above every Alpha debit closes the four alerts automatically.
    await app.updateThresholds(OFFICER, 'co-alpha', { liquidityFloorKobo: 2_000_000_00, largeTransferThresholdKobo: 9_000_000_00 });
    expect(await app.listAlerts(OFFICER, { companyId: 'co-alpha', rule: 'large_outgoing_transfer', status: 'open' })).toHaveLength(0);
    expect(await app.listAlerts(OFFICER, { companyId: 'co-alpha', rule: 'large_outgoing_transfer', status: 'resolved' })).toHaveLength(4);

    // Lowering it again does not duplicate them: the fingerprints already exist.
    await app.updateThresholds(OFFICER, 'co-alpha', { liquidityFloorKobo: 2_000_000_00, largeTransferThresholdKobo: 5_000_000_00 });
    expect(await app.listAlerts(OFFICER, { companyId: 'co-alpha', rule: 'large_outgoing_transfer' })).toHaveLength(4);
    const check = await app.runRiskCheck(OFFICER);
    expect(check.raised).toBe(0);
  });
});
