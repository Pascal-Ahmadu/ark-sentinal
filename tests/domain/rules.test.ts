import { describe, expect, it } from 'vitest';
import { categorise } from '@/lib/domain/categorise';
import { forecastBalance } from '@/lib/domain/forecast';
import { dailySeries, runLedger } from '@/lib/domain/ledger';
import { behaviourDeviation, effectiveSettings, evaluateRules, inflowDrop, outflowSpike, unusualFrequency, type CompanyLedger } from '@/lib/domain/rules';
import type { BankAccount, Company, Transaction } from '@/lib/domain/types';

const company: Company = { id: 'co', name: 'Co', sector: 's', liquidityFloorKobo: 1_000_000_00, largeTransferThresholdKobo: 50_000_000_00, ruleSettings: null };
const account: BankAccount = { id: 'a', companyId: 'co', bank: 'bank_a', accountSuffix: '1234', openingBalanceKobo: 10_000_000_00, openingDate: '2026-12-01' };

let seq = 0;
const txn = (day: number, direction: 'credit' | 'debit', naira: number, description = 'Transfer to X'): Transaction => ({
  id: `t${++seq}`,
  companyId: 'co',
  accountId: 'a',
  bank: 'bank_a',
  accountSuffix: '1234',
  reference: `R${seq}`,
  direction,
  amountKobo: naira * 100,
  occurredAt: `2026-12-${String(day).padStart(2, '0')}T09:00:00.000Z`,
  description,
  counterparty: null,
  reportedBalanceKobo: null,
  sourceEmailId: 'e',
  importRunId: 'i',
  postedAt: '2026-12-31T00:00:00.000Z',
});

const ledgerOf = (txns: Transaction[]): CompanyLedger => ({ company, accounts: [{ account, entries: runLedger(account, txns) }] });

describe('effectiveSettings', () => {
  it('merges overrides onto defaults and clamps nonsense', () => {
    expect(effectiveSettings({ ruleSettings: null }).windowDays).toBe(3);
    expect(effectiveSettings({ ruleSettings: { windowDays: 7, concentrationShare: 5, negativeCashFlowDays: 0 } })).toMatchObject({ windowDays: 7, concentrationShare: 1, negativeCashFlowDays: 2 });
  });
});

describe('inflowDrop', () => {
  it('fires when a window’s inflows fall by the configured share', () => {
    const txns = [txn(1, 'credit', 1000), txn(2, 'credit', 1000), txn(3, 'credit', 1000), txn(4, 'credit', 100), txn(5, 'credit', 100), txn(6, 'credit', 100)];
    const out = inflowDrop(ledgerOf(txns));
    expect(out).toHaveLength(1);
    expect(out[0].data.dropShare).toBeCloseTo(0.9, 5);
    expect(out[0].severity).toBe('high');
    expect(out[0].fingerprint).toBe('inflow_drop:co:2026-12-04');
  });

  it('stays quiet when inflows hold up', () => {
    const txns = [txn(1, 'credit', 1000), txn(2, 'credit', 1000), txn(3, 'credit', 1000), txn(4, 'credit', 900), txn(5, 'credit', 900), txn(6, 'credit', 900)];
    expect(inflowDrop(ledgerOf(txns))).toHaveLength(0);
  });
});

describe('outflowSpike', () => {
  it('fires when outflows exceed the prior window by the multiplier', () => {
    const txns = [txn(1, 'debit', 100), txn(2, 'debit', 100), txn(3, 'debit', 100), txn(4, 'debit', 400), txn(5, 'debit', 400), txn(6, 'debit', 100)];
    const out = outflowSpike(ledgerOf(txns));
    expect(out).toHaveLength(1);
    expect(out[0].data.ratio).toBeCloseTo(3, 5);
  });
});

describe('unusualFrequency', () => {
  it('flags a day with far more transactions than usual', () => {
    const txns = [txn(1, 'debit', 10), txn(2, 'debit', 10), txn(3, 'debit', 10), txn(4, 'debit', 10), txn(5, 'debit', 10), ...Array.from({ length: 8 }, () => txn(6, 'debit', 10))];
    const out = unusualFrequency(ledgerOf(txns));
    expect(out).toHaveLength(1);
    expect(out[0].data.from).toBe('2026-12-06');
    expect(out[0].transactionIds).toHaveLength(8);
  });
});

describe('behaviourDeviation', () => {
  it('flags a debit far above the historical pattern but below the hard threshold', () => {
    const txns = [...Array.from({ length: 10 }, (_, i) => txn(i + 1, 'debit', 100 + (i % 2) * 20)), txn(12, 'debit', 5_000)];
    const out = behaviourDeviation(ledgerOf(txns));
    expect(out).toHaveLength(1);
    expect(out[0].data.reference).toBe(txns.at(-1)!.reference);
  });

  it('leaves it to the large-transfer rule above the threshold', () => {
    const txns = [...Array.from({ length: 10 }, (_, i) => txn(i + 1, 'debit', 100 + (i % 2) * 20)), txn(12, 'debit', 60_000_000)];
    expect(behaviourDeviation(ledgerOf(txns))).toHaveLength(0);
  });
});

describe('evaluateRules with company overrides', () => {
  it('honours a stricter per-company inflow-drop share', () => {
    const txns = [txn(1, 'credit', 1000), txn(2, 'credit', 1000), txn(3, 'credit', 1000), txn(4, 'credit', 800), txn(5, 'credit', 800), txn(6, 'credit', 800)];
    const lenient = evaluateRules({ ...ledgerOf(txns), company: { ...company, ruleSettings: null } }).filter((c) => c.rule === 'inflow_drop');
    const strict = evaluateRules({ ...ledgerOf(txns), company: { ...company, ruleSettings: { inflowDropShare: 0.1 } } }).filter((c) => c.rule === 'inflow_drop');
    expect(lenient).toHaveLength(0);
    expect(strict).toHaveLength(1);
  });
});

describe('categorise', () => {
  it('maps narrations to business activities deterministically', () => {
    expect(categorise('Transfer to Fuel supplier', 'debit')).toBe('fuel_energy');
    expect(categorise('Transfer to Haulage Partners', 'debit')).toBe('logistics');
    expect(categorise('Transfer to Bank and operational fees', 'debit')).toBe('bank_fees');
    expect(categorise('Transfer from Export settlement', 'credit')).toBe('export_proceeds');
    expect(categorise('Sales receipts', 'credit')).toBe('sales_receipts');
    expect(categorise('Global Trading Ltd', 'credit')).toBe('customer_payment');
    expect(categorise('Transfer to XYZ Suppliers', 'debit')).toBe('supplier_payment');
    expect(categorise('Something odd', 'debit')).toBe('other');
  });
});

describe('forecastBalance', () => {
  it('projects the trailing average net forward and finds the floor breach', () => {
    const txns = Array.from({ length: 7 }, (_, i) => txn(i + 1, 'debit', 500_000));
    const series = dailySeries(account.openingBalanceKobo, account.openingDate, runLedger(account, txns));
    const f = forecastBalance(series, 5_000_000_00, 14, 7);
    expect(f.points).toHaveLength(14);
    expect(f.dailyNetKobo).toBe(-500_000_00);
    expect(f.points[0].date).toBe('2026-12-08');
    expect(f.points[0].projectedKobo).toBe(series.at(-1)!.closingBalanceKobo - 500_000_00);
    expect(f.floorBreachDate).toBe('2026-12-11');
  });

  it('returns an empty forecast with no history', () => {
    expect(forecastBalance([], 0).points).toEqual([]);
  });
});
