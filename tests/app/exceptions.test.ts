/**
 * Set-aside emails are not dead ends: an officer corrects and posts them, or
 * closes them with a reason. Either way the ledger, the audit log and the
 * exception agree afterwards, and nothing can be posted twice.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { AccessDeniedError, InvalidTransitionError, ValidationError, type ExceptionView, type MonitoringApp } from '@/lib/app/contract';
import type { Store } from '@/lib/app/ports';
import { createTestApp, OFFICER, PORTFOLIO, readData } from '../support/fixtures';

const ALPHA_A = { bank: 'bank_a' as const, accountSuffix: '1234' };

describe('resolving set-aside emails', () => {
  let app: MonitoringApp;
  let store: Store;
  let exceptions: ExceptionView[];

  beforeEach(async () => {
    ({ app, store } = await createTestApp());
    await app.importNotifications(OFFICER, { fileName: 'transaction_alerts_raw.csv', content: readData('transaction_alerts_raw.csv') });
    exceptions = await app.listExceptions(OFFICER);
  });

  const byRef = (reference: string) => exceptions.find((e) => e.exception.reference === reference)!.exception;

  it('keeps what the extractor could read so the officer starts from it', () => {
    const incomplete = byRef('TXNINCOMPLETE');
    expect(incomplete.status).toBe('open');
    expect(incomplete.candidate).toMatchObject({ bank: 'bank_a', reference: 'TXNINCOMPLETE' });
    const unmapped = byRef('TXNUNKNOWN');
    expect(unmapped.candidate).toMatchObject({ reference: 'TXNUNKNOWN', amountKobo: expect.any(Number) });
  });

  it('posts a corrected transaction, moves the balance by exactly that amount and closes the exception', async () => {
    const before = (await app.getCompany(OFFICER, 'co-alpha')).estimatedBalanceKobo;
    const x = byRef('TXNINCOMPLETE');
    const txn = await app.postException(OFFICER, x.id, {
      ...ALPHA_A,
      reference: 'TXNINCOMPLETE',
      direction: 'debit',
      amountKobo: 125_000_00,
      occurredAt: '2026-12-20T10:00:00.000Z',
      description: 'Transfer to Fuel Depot (amount confirmed by phone)',
      counterparty: 'Fuel Depot',
      reportedBalanceKobo: null,
    });
    expect(txn.companyId).toBe('co-alpha');
    expect(txn.sourceEmailId).toBe(x.emailId);
    expect(txn.importRunId).toBe(x.importRunId);

    const after = (await app.getCompany(OFFICER, 'co-alpha')).estimatedBalanceKobo;
    expect(before - after).toBe(125_000_00);

    const closed = (await store.exceptions.get(x.id))!;
    expect(closed).toMatchObject({ status: 'posted', postedTransactionId: txn.id, resolvedBy: OFFICER.userId });
    const audit = await store.auditLog.where({ action: 'exception.posted' });
    expect(audit).toHaveLength(1);
    expect(audit[0].details).toMatchObject({ transactionId: txn.id, reference: 'TXNINCOMPLETE' });
  });

  it('refuses to post a reference that is already on the account', async () => {
    const x = byRef('TXNINCOMPLETE');
    await expect(
      app.postException(OFFICER, x.id, { ...ALPHA_A, reference: 'TXN002', direction: 'debit', amountKobo: 100, occurredAt: '2026-12-20T10:00:00.000Z', description: 'x', counterparty: null, reportedBalanceKobo: null }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect((await store.exceptions.get(x.id))!.status).toBe('open');
  });

  it('refuses an account that is not in the registry, and tells the officer to add it first', async () => {
    const x = byRef('TXNUNKNOWN');
    const attempt = app.postException(OFFICER, x.id, { bank: 'bank_a', accountSuffix: '9999', reference: 'TXNUNKNOWN', direction: 'credit', amountKobo: 100, occurredAt: '2026-12-20T10:00:00.000Z', description: 'x', counterparty: null, reportedBalanceKobo: null });
    await expect(attempt).rejects.toThrow(/not in the registry/);
  });

  it('validates the corrected fields like any other candidate', async () => {
    const x = byRef('TXNINCOMPLETE');
    const attempt = app.postException(OFFICER, x.id, { ...ALPHA_A, reference: 'TXNINCOMPLETE', direction: 'debit', amountKobo: 0, occurredAt: 'yesterday', description: 'x', counterparty: null, reportedBalanceKobo: null });
    await expect(attempt).rejects.toBeInstanceOf(ValidationError);
  });

  it('dismisses with a note and will not post or dismiss the same email twice', async () => {
    const x = byRef('TXNFAILED');
    const closed = await app.dismissException(OFFICER, x.id, 'Bank confirmed the transfer failed; nothing left the account.');
    expect(closed.status).toBe('dismissed');
    expect(closed.resolutionNote).toMatch(/failed/);
    await expect(app.dismissException(OFFICER, x.id, 'again')).rejects.toBeInstanceOf(InvalidTransitionError);
    await expect(app.postException(OFFICER, x.id, { ...ALPHA_A, reference: 'TXNFAILED', direction: 'debit', amountKobo: 100, occurredAt: '2026-12-20T10:00:00.000Z', description: 'x', counterparty: null, reportedBalanceKobo: null })).rejects.toBeInstanceOf(InvalidTransitionError);
    expect(await store.auditLog.where({ action: 'exception.dismissed' })).toHaveLength(1);
  });

  it('requires a reason to dismiss', async () => {
    const x = byRef('TXNFAILED');
    await expect(app.dismissException(OFFICER, x.id, '  ')).rejects.toBeInstanceOf(ValidationError);
  });

  it('treats duplicates as informational: they cannot be posted', async () => {
    const dup = exceptions.find((e) => e.exception.reason === 'duplicate')!.exception;
    const c = dup.candidate!;
    await expect(app.postException(OFFICER, dup.id, { bank: c.bank!, accountSuffix: c.accountSuffix!, reference: c.reference!, direction: c.direction!, amountKobo: c.amountKobo!, occurredAt: c.occurredAt!, description: c.description ?? '', counterparty: null, reportedBalanceKobo: null })).rejects.toBeInstanceOf(InvalidTransitionError);
  });

  it('is officer-only', async () => {
    const x = byRef('TXNFAILED');
    await expect(app.dismissException(PORTFOLIO, x.id, 'nope')).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
