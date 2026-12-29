/**
 * Statement ingestion and reconciliation through the application layer on an
 * in-memory store. The sample statement in data/samples/ is derived from the
 * dataset's real posted transactions, with the 10th posted transaction
 * omitted and one service-charge line appended, so every bucket shows up.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { AccessDeniedError, NotFoundError, ValidationError, type MonitoringApp, type StatementView } from '@/lib/app/contract';
import type { Store } from '@/lib/app/ports';
import { runLedger, signed } from '@/lib/domain/ledger';
import type { Transaction } from '@/lib/domain/types';
import { ALPHA_FINANCE, createTestApp, EXPECTED, OFFICER, PORTFOLIO, readData } from '../support/fixtures';

const ACCOUNT_ID = 'acct-alpha-a-1234';
const FILE = 'alpha_bank_a_1234_statement.csv';

describe('importing the Alpha sample statement', () => {
  let app: MonitoringApp;
  let store: Store;
  let view: StatementView;
  let omitted: Transaction;

  beforeAll(async () => {
    ({ app, store } = await createTestApp());
    await app.importNotifications(OFFICER, { fileName: 'transaction_alerts_raw.csv', content: readData('transaction_alerts_raw.csv') });
    const account = (await store.accounts.get(ACCOUNT_ID))!;
    omitted = runLedger(account, await store.transactions.where({ accountId: ACCOUNT_ID }))[9].transaction;
    view = await app.importStatement(OFFICER, { accountId: ACCOUNT_ID, fileName: FILE, content: readData(`samples/${FILE}`) });
  });

  it('accounts for every line: all but the appended fee match, nothing mismatches', () => {
    expect(view.statement).toMatchObject({
      linesRead: EXPECTED.alpha.posted, // 90 register lines + 1 fee line
      matched: EXPECTED.alpha.posted - 1,
      mismatched: 0,
      statementOnly: 1,
      ledgerOnly: 1,
      issues: [],
    });
    const fee = view.lines.find((l) => l.status === 'statement_only');
    expect(fee).toMatchObject({ reference: 'FEE-1234-001', direction: 'debit', amountKobo: 2_500_000 });
  });

  it('lists the omitted register transaction as missing from the statement', () => {
    expect(view.statement.missingTransactionIds).toEqual([omitted.id]);
    expect(view.missing.map((t) => t.transaction.reference)).toEqual([omitted.reference]);
  });

  it('reports the closing balances off by exactly the omitted amount and the fee', () => {
    const designedGap = -signed(omitted.direction, omitted.amountKobo) - 2_500_000;
    expect(view.statement.ledgerClosingKobo).toBe(EXPECTED.alpha.closing);
    expect(view.statement.differenceKobo).toBe(designedGap);
    expect(view.statement.statementOpeningKobo).toBe(view.statement.ledgerOpeningKobo);
  });

  it('persists every matched line with a transaction that exists in the register', async () => {
    const lines = await store.statementLines.where({ statementId: view.statement.id });
    expect(lines).toHaveLength(view.statement.linesRead);
    for (const line of lines.filter((l) => l.status === 'matched')) {
      expect(line.matchedTransactionId).toBeTruthy();
      expect(await store.transactions.get(line.matchedTransactionId!)).not.toBeNull();
    }
  });

  it('rejects the identical file for the same account as a duplicate and inserts nothing', async () => {
    const before = (await store.statements.all()).length;
    await expect(app.importStatement(OFFICER, { accountId: ACCOUNT_ID, fileName: 'renamed.csv', content: readData(`samples/${FILE}`) })).rejects.toThrow(view.statement.id);
    await expect(app.importStatement(OFFICER, { accountId: ACCOUNT_ID, fileName: 'renamed.csv', content: readData(`samples/${FILE}`) })).rejects.toBeInstanceOf(ValidationError);
    expect((await store.statements.all()).length).toBe(before);
  });

  it('is officer-only to import; managers read, company users see nothing', async () => {
    await expect(app.importStatement(PORTFOLIO, { accountId: ACCOUNT_ID, fileName: FILE, content: 'Date,Debit\n' })).rejects.toBeInstanceOf(AccessDeniedError);
    const managerList = await app.listStatements(PORTFOLIO);
    expect(managerList.map((x) => x.statement.id)).toEqual([view.statement.id]);
    expect((await app.getStatement(PORTFOLIO, view.statement.id)).lines).toHaveLength(view.statement.linesRead);
    expect(await app.listStatements(ALPHA_FINANCE)).toEqual([]);
    await expect(app.getStatement(ALPHA_FINANCE, view.statement.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('filters the list by account and by company', async () => {
    expect((await app.listStatements(OFFICER, { accountId: ACCOUNT_ID })).map((x) => x.companyName)).toEqual(['Alpha Commodities']);
    expect(await app.listStatements(OFFICER, { companyId: 'co-horizon' })).toEqual([]);
  });

  it('rejects an unknown account, a non-CSV name, and an empty file', async () => {
    await expect(app.importStatement(OFFICER, { accountId: 'acct-nope', fileName: FILE, content: 'Date,Debit\n2026-12-22,1\n' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(app.importStatement(OFFICER, { accountId: ACCOUNT_ID, fileName: 'statement.txt', content: 'x' })).rejects.toBeInstanceOf(ValidationError);
    await expect(app.importStatement(OFFICER, { accountId: ACCOUNT_ID, fileName: 'empty.csv', content: '' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('audits the import with the counts', async () => {
    const entries = (await app.listAuditLog(OFFICER, 1000)).filter((e) => e.action === 'statement.imported');
    expect(entries).toHaveLength(1);
    expect(entries[0].entityId).toBe(view.statement.id);
    expect(entries[0].details).toMatchObject({
      accountId: ACCOUNT_ID,
      fileName: FILE,
      linesRead: view.statement.linesRead,
      matched: view.statement.matched,
      mismatched: 0,
      statementOnly: 1,
      ledgerOnly: 1,
      differenceKobo: view.statement.differenceKobo,
    });
  });
});
