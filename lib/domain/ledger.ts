/**
 * Deterministic ledger arithmetic: ordering, running balances, the
 * estimated-versus-reported check, flow metrics and daily series. Every
 * number the dashboard or the AI shows comes from here, never from a model.
 */

import type { BankAccount, Direction, Kobo, Transaction } from './types';

/** West Africa Time offset, the zone the dataset and the UI use. */
const WAT_OFFSET_MS = 60 * 60_000;

/** ISO instant → calendar date (YYYY-MM-DD) in West Africa Time. */
export function watDate(iso: string): string {
  return new Date(Date.parse(iso) + WAT_OFFSET_MS).toISOString().slice(0, 10);
}

export const signed = (direction: Direction, amountKobo: Kobo): Kobo => (direction === 'credit' ? amountKobo : -amountKobo);

/**
 * Posting order within an account: transaction time, then reference as the
 * tie-break for equal timestamps (the dataset README's rule for this export).
 */
export function orderTransactions<T extends Pick<Transaction, 'occurredAt' | 'reference'>>(txns: T[]): T[] {
  return [...txns].sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : a.reference < b.reference ? -1 : a.reference > b.reference ? 1 : 0));
}

export interface LedgerEntry {
  transaction: Transaction;
  balanceBeforeKobo: Kobo;
  balanceAfterKobo: Kobo;
  /** True when the bank stated a balance that differs from the running estimate. */
  mismatch: boolean;
}

/** Runs an account's posted transactions forward from its opening balance. */
export function runLedger(account: Pick<BankAccount, 'openingBalanceKobo'>, txns: Transaction[]): LedgerEntry[] {
  let balance = account.openingBalanceKobo;
  return orderTransactions(txns).map((transaction) => {
    const before = balance;
    balance += signed(transaction.direction, transaction.amountKobo);
    return {
      transaction,
      balanceBeforeKobo: before,
      balanceAfterKobo: balance,
      mismatch: transaction.reportedBalanceKobo !== null && transaction.reportedBalanceKobo !== balance,
    };
  });
}

export interface AccountPosition {
  accountId: string;
  estimatedBalanceKobo: Kobo;
  /** Most recent balance the bank itself stated, by transaction time. */
  lastReportedBalanceKobo: Kobo | null;
  lastReportedAt: string | null;
  /** Emails that stated a balance, and how many disagreed with the estimate at that point. */
  reportedCount: number;
  mismatchCount: number;
  transactionCount: number;
  /** ISO instant of the latest posted transaction, if any. */
  lastTransactionAt: string | null;
}

export function accountPosition(account: BankAccount, entries: LedgerEntry[]): AccountPosition {
  const reported = entries.filter((e) => e.transaction.reportedBalanceKobo !== null);
  const last = reported.at(-1);
  return {
    accountId: account.id,
    estimatedBalanceKobo: entries.at(-1)?.balanceAfterKobo ?? account.openingBalanceKobo,
    lastReportedBalanceKobo: last?.transaction.reportedBalanceKobo ?? null,
    lastReportedAt: last?.transaction.occurredAt ?? null,
    reportedCount: reported.length,
    mismatchCount: entries.filter((e) => e.mismatch).length,
    transactionCount: entries.length,
    lastTransactionAt: entries.at(-1)?.transaction.occurredAt ?? null,
  };
}

export interface FlowMetrics {
  inflowsKobo: Kobo;
  outflowsKobo: Kobo;
  netKobo: Kobo;
  credits: number;
  debits: number;
  count: number;
}

export const emptyFlows = (): FlowMetrics => ({ inflowsKobo: 0, outflowsKobo: 0, netKobo: 0, credits: 0, debits: 0, count: 0 });

export function flowMetrics(txns: Pick<Transaction, 'direction' | 'amountKobo'>[]): FlowMetrics {
  const m = emptyFlows();
  for (const t of txns) {
    if (t.direction === 'credit') {
      m.inflowsKobo += t.amountKobo;
      m.credits++;
    } else {
      m.outflowsKobo += t.amountKobo;
      m.debits++;
    }
  }
  m.netKobo = m.inflowsKobo - m.outflowsKobo;
  m.count = txns.length;
  return m;
}

export function addFlows(a: FlowMetrics, b: FlowMetrics): FlowMetrics {
  return {
    inflowsKobo: a.inflowsKobo + b.inflowsKobo,
    outflowsKobo: a.outflowsKobo + b.outflowsKobo,
    netKobo: a.netKobo + b.netKobo,
    credits: a.credits + b.credits,
    debits: a.debits + b.debits,
    count: a.count + b.count,
  };
}

export interface DailyPoint {
  /** YYYY-MM-DD in West Africa Time. */
  date: string;
  inflowsKobo: Kobo;
  outflowsKobo: Kobo;
  netKobo: Kobo;
  /** Balance at the end of the day (carried forward on days with no activity). */
  closingBalanceKobo: Kobo;
  count: number;
}

/** Inclusive list of YYYY-MM-DD dates. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/**
 * One point per calendar day from the opening date to the last activity (or
 * `to`), so charts show a continuous balance line. Pass several accounts'
 * entries and opening balances to get a company-level series.
 */
export function dailySeries(openingBalanceKobo: Kobo, openingDate: string, entries: LedgerEntry[], to?: string): DailyPoint[] {
  const byDay = new Map<string, Pick<Transaction, 'direction' | 'amountKobo'>[]>();
  for (const e of entries) {
    const day = watDate(e.transaction.occurredAt);
    byDay.set(day, [...(byDay.get(day) ?? []), e.transaction]);
  }
  const lastDay = [...byDay.keys()].sort().at(-1);
  const end = [to, lastDay, openingDate].filter((d): d is string => Boolean(d)).sort().at(-1)!;
  let balance = openingBalanceKobo;
  return dateRange(openingDate, end).map((date) => {
    const flows = flowMetrics(byDay.get(date) ?? []);
    balance += flows.netKobo;
    return { date, inflowsKobo: flows.inflowsKobo, outflowsKobo: flows.outflowsKobo, netKobo: flows.netKobo, closingBalanceKobo: balance, count: flows.count };
  });
}

/** Sums per-account daily series into one company series (dates unioned, balances added). */
export function mergeDailySeries(series: DailyPoint[][]): DailyPoint[] {
  const dates = [...new Set(series.flat().map((p) => p.date))].sort();
  return dates.map((date) => {
    const point: DailyPoint = { date, inflowsKobo: 0, outflowsKobo: 0, netKobo: 0, closingBalanceKobo: 0, count: 0 };
    for (const s of series) {
      // An account contributes its closing balance on or before this date.
      const at = s.filter((p) => p.date <= date).at(-1);
      if (at) point.closingBalanceKobo += at.closingBalanceKobo;
      const same = s.find((p) => p.date === date);
      if (same) {
        point.inflowsKobo += same.inflowsKobo;
        point.outflowsKobo += same.outflowsKobo;
        point.netKobo += same.netKobo;
        point.count += same.count;
      }
    }
    return point;
  });
}

/** Transactions whose WAT date falls inside [from, to] (either bound optional, YYYY-MM-DD). */
export function inPeriod<T extends Pick<Transaction, 'occurredAt'>>(txns: T[], from?: string, to?: string): T[] {
  return txns.filter((t) => {
    const d = watDate(t.occurredAt);
    return (!from || d >= from) && (!to || d <= to);
  });
}
