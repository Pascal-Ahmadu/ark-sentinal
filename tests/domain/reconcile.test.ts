import { describe, expect, it } from 'vitest';
import { runLedger } from '@/lib/domain/ledger';
import { parseStatementAmount, parseStatementCsv, parseStatementDate, readCsv, reconcileStatement } from '@/lib/domain/reconcile';
import type { BankAccount, Transaction } from '@/lib/domain/types';

const account: BankAccount = { id: 'acct-1', companyId: 'co-alpha', bank: 'bank_a', accountSuffix: '1234', openingBalanceKobo: 800_000_000, openingDate: '2026-12-21' };

const txn = (reference: string, occurredAt: string, direction: 'credit' | 'debit', amountKobo: number, description = ''): Transaction => ({
  id: `id-${reference}`,
  companyId: 'co-alpha',
  accountId: 'acct-1',
  bank: 'bank_a',
  accountSuffix: '1234',
  reference,
  direction,
  amountKobo,
  occurredAt,
  description,
  counterparty: null,
  reportedBalanceKobo: null,
  sourceEmailId: 'e',
  importRunId: 'r',
  postedAt: occurredAt,
});

const entries = runLedger(account, [
  txn('TXN001', '2026-12-22T08:00:00Z', 'credit', 250_000_000, 'Sales receipt'),
  txn('TXN002', '2026-12-22T10:00:00Z', 'debit', 850_000_000, 'Transfer to XYZ Suppliers'),
  txn('TXN003', '2026-12-23T09:00:00Z', 'debit', 12_500_000, 'Bank charges'),
  txn('TXN004', '2026-12-24T09:00:00Z', 'credit', 90_000_000, 'Export proceeds'),
]);

describe('statement CSV reading', () => {
  it('reads quoted fields, CRLF and a BOM', () => {
    expect(readCsv('﻿a,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"'],
    ]);
  });

  it('reads bank-style amounts and dates', () => {
    expect(parseStatementAmount('₦1,250,000.00')).toBe(125_000_000);
    expect(parseStatementAmount('(2,500.50)')).toBe(-250_050);
    expect(parseStatementAmount('')).toBeNull();
    expect(parseStatementDate('22/12/2026')).toBe('2026-12-22');
    expect(parseStatementDate('2026-12-22 10:15')).toBe('2026-12-22');
    expect(parseStatementDate('22 Dec 2026')).toBe('2026-12-22');
    expect(parseStatementDate('yesterday')).toBeNull();
  });

  it('accepts debit/credit columns or a signed amount with a type column', () => {
    const split = parseStatementCsv('Date,Narration,Reference,Debit,Credit,Balance\n22/12/2026,Sales,TXN001,,"2,500,000.00","10,500,000.00"\n22/12/2026,Supplier,TXN002,"8,500,000.00",,"2,000,000.00"\n');
    expect(split.issues).toEqual([]);
    expect(split.lines.map((l) => [l.reference, l.direction, l.amountKobo, l.balanceKobo])).toEqual([
      ['TXN001', 'credit', 250_000_000, 1_050_000_000],
      ['TXN002', 'debit', 850_000_000, 200_000_000],
    ]);
    const signed = parseStatementCsv('Date,Description,Amount,Type\n2026-12-23,Charges,-125000,DR\n2026-12-24,Proceeds,900000,CR\n');
    expect(signed.lines.map((l) => [l.direction, l.amountKobo])).toEqual([
      ['debit', 12_500_000],
      ['credit', 90_000_000],
    ]);
  });

  it('reports unreadable rows instead of dropping them silently', () => {
    const out = parseStatementCsv('Date,Debit,Credit\nnot a date,1,\n2026-12-22,,\n');
    expect(out.lines).toEqual([]);
    expect(out.issues).toHaveLength(2);
  });
});

describe('reconcileStatement', () => {
  const csv = [
    'Date,Narration,Reference,Debit,Credit,Balance',
    '22/12/2026,Sales receipt,TXN001,,"2,500,000.00","10,500,000.00"',
    '22/12/2026,Transfer to XYZ Suppliers,TXN002,"8,500,000.00",,"2,000,000.00"',
    '23/12/2026,Bank charges,TXN003,"135,000.00",,"1,865,000.00"', // amount differs from the ledger (125,000)
    '23/12/2026,SMS alert fee,,"500.00",,"1,864,500.00"', // not in the ledger, no reference
    '24/12/2026,Export proceeds,,,"900,000.00","2,764,500.00"', // no reference: matched by date, direction and amount
  ].join('\n');

  it('matches by reference, then by shape, and classifies the rest', () => {
    const { lines } = parseStatementCsv(csv);
    const r = reconcileStatement(lines, entries);
    expect(r.periodFrom).toBe('2026-12-22');
    expect(r.periodTo).toBe('2026-12-24');
    expect(r.matched.map((m) => m.reference).sort()).toEqual(['TXN001', 'TXN002', 'TXN004']);
    expect(r.mismatched).toHaveLength(1);
    expect(r.mismatched[0]).toMatchObject({ reference: 'TXN003', ledgerKobo: 12_500_000 });
    expect(r.mismatched[0].line.amountKobo).toBe(13_500_000);
    expect(r.statementOnly.map((l) => l.description)).toEqual(['SMS alert fee']);
    expect(r.ledgerOnly).toEqual([]);
    // Ledger closing: 8,000,000 + 2,500,000 - 8,500,000 - 125,000 + 900,000 = 2,775,000.
    expect(r.ledgerClosingKobo).toBe(277_500_000);
    expect(r.statementClosingKobo).toBe(276_450_000);
    expect(r.differenceKobo).toBe(-1_050_000);
  });

  it('lists ledger rows inside the period that the statement lacks', () => {
    const { lines } = parseStatementCsv('Date,Reference,Debit,Credit\n22/12/2026,TXN001,,"2,500,000.00"\n');
    const r = reconcileStatement(lines, entries);
    expect(r.matched).toHaveLength(1);
    expect(r.ledgerOnly.map((t) => t.reference)).toEqual(['TXN002']);
    expect(r.statementClosingKobo).toBeNull();
    expect(r.differenceKobo).toBeNull();
  });
});

// ---------- matching edge cases and the balance comparison ----------

const stmtLine = (line: number, date: string, reference: string, direction: 'credit' | 'debit', amountKobo: number, balanceKobo: number | null = null) => ({
  line,
  date,
  description: `line ${line}`,
  reference,
  direction,
  amountKobo,
  balanceKobo,
});

describe('reconcileStatement edge cases', () => {
  it('a reference is consumed once: a duplicate statement ref falls through to pass 2, then statementOnly', () => {
    const twoEntries = runLedger(account, [txn('TXN001', '2026-12-22T08:00:00Z', 'credit', 100)]);
    const r = reconcileStatement([stmtLine(1, '2026-12-22', 'TXN001', 'credit', 100), stmtLine(2, '2026-12-22', 'TXN001', 'credit', 100)], twoEntries, account.openingBalanceKobo);
    expect(r.matched).toHaveLength(1);
    expect(r.statementOnly.map((l) => l.line)).toEqual([2]);
  });

  it('a reference hit with a different amount or direction lands in mismatched, never statementOnly', () => {
    const one = runLedger(account, [txn('TXN001', '2026-12-22T08:00:00Z', 'credit', 100)]);
    const r = reconcileStatement([stmtLine(1, '2026-12-22', 'TXN001', 'debit', 100)], one, account.openingBalanceKobo);
    expect(r.matched).toEqual([]);
    expect(r.mismatched).toHaveLength(1);
    expect(r.mismatched[0]).toMatchObject({ ledgerKobo: 100, ledgerDirection: 'credit' });
  });

  it('pass 2 is one-to-one: equal date+amount+direction twins pair up exactly once each', () => {
    const twins = runLedger(account, [txn('TXNA', '2026-12-22T08:00:00Z', 'debit', 500), txn('TXNB', '2026-12-22T09:00:00Z', 'debit', 500)]);
    const both = reconcileStatement([stmtLine(1, '2026-12-22', '', 'debit', 500), stmtLine(2, '2026-12-22', '', 'debit', 500)], twins, account.openingBalanceKobo);
    expect(both.matched).toHaveLength(2);
    expect(new Set(both.matched.map((m) => m.transactionId)).size).toBe(2);
    expect(both.statementOnly).toEqual([]);
    expect(both.ledgerOnly).toEqual([]);

    const single = reconcileStatement([stmtLine(1, '2026-12-22', '', 'debit', 500)], twins, account.openingBalanceKobo);
    expect(single.matched).toHaveLength(1);
    expect(single.ledgerOnly).toHaveLength(1);
  });

  it('keeps out-of-period register transactions out of ledgerOnly', () => {
    const spread = runLedger(account, [txn('TXN001', '2026-12-22T08:00:00Z', 'credit', 100), txn('TXN099', '2027-01-15T08:00:00Z', 'debit', 200)]);
    const r = reconcileStatement([stmtLine(1, '2026-12-22', 'TXN001', 'credit', 100)], spread, account.openingBalanceKobo);
    expect(r.ledgerOnly).toEqual([]);
    expect(r.periodTo).toBe('2026-12-22');
  });

  it('backs the opening balance out of the first balance-bearing line and compares it to the estimate', () => {
    // Opening 8,000,000.00; the statement starts on day two, after TXN001 (+2,500,000.00) posted on day one.
    const r = reconcileStatement(
      [stmtLine(1, '2026-12-23', 'TXN003', 'debit', 12_500_000, 1_037_500_000), stmtLine(2, '2026-12-24', 'TXN004', 'credit', 90_000_000, 1_127_500_000)],
      entries,
      account.openingBalanceKobo,
    );
    // 1,037,500,000 + 12,500,000 backed out = 1,050,000,000 = the ledger balance after TXN001 and TXN002.
    expect(r.statementOpeningKobo).toBe(1_050_000_000);
    expect(r.ledgerOpeningKobo).toBe(200_000_000); // after TXN001 (+250m) and TXN002 (-850m) on 22 Dec
    expect(r.openingDifferenceKobo).toBe(850_000_000);
    expect(r.statementClosingKobo).toBe(1_127_500_000);
  });

  it('falls back to the configured opening balance before the first posted transaction and with no entries', () => {
    const r = reconcileStatement([stmtLine(1, '2026-12-21', 'TXN000', 'credit', 100, 800_000_100)], entries, account.openingBalanceKobo);
    expect(r.ledgerOpeningKobo).toBe(800_000_000);
    expect(r.statementOpeningKobo).toBe(800_000_000);
    expect(r.openingDifferenceKobo).toBe(0);

    const empty = reconcileStatement([stmtLine(1, '2026-12-21', 'TXN000', 'credit', 100)], [], account.openingBalanceKobo);
    expect(empty.ledgerClosingKobo).toBe(800_000_000);
    expect(empty.ledgerOpeningKobo).toBe(800_000_000);
    expect(empty.statementOpeningKobo).toBeNull();
    expect(empty.openingDifferenceKobo).toBeNull();
    expect(empty.differenceKobo).toBeNull();
  });

  it('takes the closing balance from the last balance-bearing line by date then line number', () => {
    const r = reconcileStatement(
      [stmtLine(2, '2026-12-24', 'TXN004', 'credit', 90_000_000, 777), stmtLine(1, '2026-12-24', 'TXNX', 'debit', 5, null)],
      entries,
      account.openingBalanceKobo,
    );
    expect(r.statementClosingKobo).toBe(777);
  });
});
