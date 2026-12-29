/**
 * Conformance test for the Drizzle Store adapter on the production schema,
 * backed by a real SQLite database (node:sqlite) with the committed
 * migrations applied. Proves the adapter honours the Table port semantics
 * the in-memory store defines, then runs the supplied export through the
 * full application layer on top of it.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { Store } from '@/lib/app/ports';
import { createSqliteTestDb } from '../support/sqlite-db';
import { createTestApp, EXPECTED, OFFICER, readData } from '../support/fixtures';

let store: Store;

beforeEach(() => {
  store = createSqliteTestDb().store;
});

describe('Table port semantics on SQLite', () => {
  it('get returns null for a missing id', async () => {
    expect(await store.companies.get('nope')).toBeNull();
  });

  it('insert then get round-trips a row', async () => {
    const row = { id: 'co-1', name: 'One', sector: 'Trade', liquidityFloorKobo: 100, largeTransferThresholdKobo: 200, ruleSettings: null };
    await store.companies.insert(row);
    expect(await store.companies.get('co-1')).toEqual(row);
  });

  it('rejects duplicate ids', async () => {
    await store.companies.insert({ id: 'co-1', name: 'A', sector: 's', liquidityFloorKobo: 0, largeTransferThresholdKobo: 1, ruleSettings: null });
    await expect(store.companies.insert({ id: 'co-1', name: 'B', sector: 's', liquidityFloorKobo: 0, largeTransferThresholdKobo: 1, ruleSettings: null })).rejects.toThrow();
  });

  it('all() preserves insertion order', async () => {
    for (const id of ['c', 'a', 'b']) await store.companies.insert({ id, name: id, sector: 's', liquidityFloorKobo: 0, largeTransferThresholdKobo: 1, ruleSettings: null });
    expect((await store.companies.all()).map((r) => r.id)).toEqual(['c', 'a', 'b']);
  });

  it('where() filters on equality and on null', async () => {
    await store.users.insert({ id: 'u1', email: 'a@x', name: 'A', role: 'officer', partyId: null });
    await store.users.insert({ id: 'u2', email: 'b@x', name: 'B', role: 'company', partyId: 'co-1' });
    await store.users.insert({ id: 'u3', email: 'c@x', name: 'C', role: 'company', partyId: 'co-2' });
    expect((await store.users.where({ role: 'company' })).map((u) => u.id)).toEqual(['u2', 'u3']);
    expect((await store.users.where({ partyId: null })).map((u) => u.id)).toEqual(['u1']);
    expect((await store.users.where({ role: 'company', partyId: 'co-2' })).map((u) => u.id)).toEqual(['u3']);
    expect(await store.users.where({ email: 'zzz' })).toEqual([]);
  });

  it('update merges a patch and returns the stored row', async () => {
    await store.companies.insert({ id: 'co-1', name: 'Old', sector: 'Agri', liquidityFloorKobo: 0, largeTransferThresholdKobo: 1, ruleSettings: null });
    const updated = await store.companies.update('co-1', { name: 'New' });
    expect(updated).toEqual({ id: 'co-1', name: 'New', sector: 'Agri', liquidityFloorKobo: 0, largeTransferThresholdKobo: 1, ruleSettings: null });
    expect(await store.companies.get('co-1')).toEqual(updated);
  });

  it('update of a missing row throws', async () => {
    await expect(store.companies.update('missing', { name: 'x' })).rejects.toThrow();
  });

  it('round-trips JSON and nullable columns', async () => {
    await store.alerts.insert({
      id: 'al-1',
      companyId: 'co-1',
      accountId: null,
      rule: 'low_liquidity',
      severity: 'high',
      status: 'open',
      message: 'm',
      data: { floorKobo: 200, note: null, ref: 'TXN001' },
      transactionIds: ['t1', 't2'],
      fingerprint: 'low_liquidity:bank_a:1234:TXN001',
      createdAt: '2026-12-23T00:00:00Z',
      resolvedAt: null,
      resolutionNote: null,
    });
    const stored = await store.alerts.get('al-1');
    expect(stored?.data).toEqual({ floorKobo: 200, note: null, ref: 'TXN001' });
    expect(stored?.transactionIds).toEqual(['t1', 't2']);
    expect(stored?.accountId).toBeNull();
  });

  it('enforces the transaction identity at the database, not only in code', async () => {
    const base = {
      companyId: 'co-1',
      accountId: 'a-1',
      bank: 'bank_a' as const,
      accountSuffix: '1234',
      reference: 'TXN001',
      direction: 'credit' as const,
      amountKobo: 100,
      occurredAt: '2026-12-23T00:00:00.000Z',
      description: 'd',
      counterparty: null,
      reportedBalanceKobo: null,
      sourceEmailId: 'e-1',
      importRunId: 'i-1',
      postedAt: '2026-12-23T00:00:00.000Z',
    };
    await store.transactions.insert({ id: 't-1', ...base });
    await expect(store.transactions.insert({ id: 't-2', ...base })).rejects.toThrow();
  });
});

describe('application layer on the SQLite adapter', () => {
  it('reproduces the oracle figures on a real database', async () => {
    const { app } = await createTestApp(store);
    const report = await app.importNotifications(OFFICER, { fileName: 'transaction_alerts.mbox', content: readData('transaction_alerts.mbox') });
    expect(report.run).toMatchObject({ posted: EXPECTED.posted, duplicates: EXPECTED.duplicates, setAside: EXPECTED.setAside });
    const portfolio = await app.portfolio(OFFICER);
    expect(portfolio.estimatedBalanceKobo).toBe(EXPECTED.alpha.closing + EXPECTED.horizon.closing);
    expect(portfolio.companies.map((c) => c.mismatchCount)).toEqual([0, 0]);
    expect((await app.listAlerts(OFFICER, { rule: 'large_outgoing_transfer' })).length).toBe(EXPECTED.largeTransferRefs.length);
  });
});
