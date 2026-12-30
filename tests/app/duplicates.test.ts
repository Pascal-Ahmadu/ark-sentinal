/**
 * Duplicate handling beyond exact resends: a later notification that reuses a
 * posted reference with different figures is never posted and never replaces
 * the original, and an officer cannot force it through the set-aside flow
 * under the same reference. The ledger moves only when identity is new.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { MonitoringApp } from '@/lib/app/contract';
import type { Store } from '@/lib/app/ports';
import { createTestApp, OFFICER, readData } from '../support/fixtures';

const email = (reference: string, amount: string, subject = 'Bank A Debit Alert - Acct *1234') => `From alerts@bank-a.example Thu, 31 Dec 2026 09:00:00 +0100
From: Bank A Alerts <alerts@bank-a.example>
To: portfolio-alerts@bas-finance.example
Date: Thu, 31 Dec 2026 09:00:00 +0100
Subject: ${subject}
Message-ID: <${reference.toLowerCase()}-again@synthetic.example>
Content-Type: text/plain; charset="utf-8"

Dear Customer,

A debit transaction has been processed on your account.
Account: ******1234
Transaction Type: DEBIT
Amount: NGN ${amount}
Transaction Date: 31-Dec-2026 09:00 WAT
Narration: Transfer to XYZ Suppliers
Reference: ${reference}
Available Balance: NGN 2,000,000.00

Thank you for banking with Bank A.
`;

describe('a reused reference with different figures', () => {
  let app: MonitoringApp;
  let store: Store;
  let balanceBefore: number;

  beforeAll(async () => {
    ({ app, store } = await createTestApp());
    await app.importNotifications(OFFICER, { fileName: 'transaction_alerts.mbox', content: readData('transaction_alerts.mbox') });
    balanceBefore = (await app.getCompany(OFFICER, 'co-alpha')).estimatedBalanceKobo;
  });

  it('is set aside as a duplicate that names the discrepancy, and the ledger does not move', async () => {
    const report = await app.importNotifications(OFFICER, { fileName: 'txn002-corrected.mbox', content: email('TXN002', '8,600,000.00') });
    expect(report.run).toMatchObject({ emailsRead: 1, posted: 0, duplicates: 1, setAside: 0 });
    const dup = report.exceptions[0].exception;
    expect(dup.reason).toBe('duplicate');
    expect(dup.message).toMatch(/different details/);
    expect(dup.duplicateOfTransactionId).toBeTruthy();
    const original = await store.transactions.get(dup.duplicateOfTransactionId!);
    expect(original?.amountKobo).toBe(850_000_000);
    expect((await app.getCompany(OFFICER, 'co-alpha')).estimatedBalanceKobo).toBe(balanceBefore);
  });

  it('cannot be forced in under the same reference, but can be posted under a distinct one', async () => {
    const [dup] = (await app.listExceptions(OFFICER)).filter((e) => e.exception.reason === 'duplicate' && e.exception.message.includes('different details'));
    const fields = { bank: 'bank_a' as const, accountSuffix: '1234', direction: 'debit' as const, amountKobo: 860_000_000, occurredAt: '2026-12-31T08:00:00.000Z', description: 'Transfer to XYZ Suppliers (correction)', counterparty: 'XYZ Suppliers', reportedBalanceKobo: null };
    await expect(app.postException(OFFICER, dup.exception.id, { ...fields, reference: 'TXN002' })).rejects.toThrow();
    // Duplicates are informational by design; a genuinely new transaction is posted by re-importing it under its own reference.
    const fresh = await app.importNotifications(OFFICER, { fileName: 'txn002b.mbox', content: email('TXN002B', '8,600,000.00') });
    expect(fresh.run).toMatchObject({ posted: 1, duplicates: 0 });
    expect((await app.getCompany(OFFICER, 'co-alpha')).estimatedBalanceKobo).toBe(balanceBefore - 860_000_000);
  });
});
