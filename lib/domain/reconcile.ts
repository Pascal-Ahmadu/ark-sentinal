/**
 * Bank-statement reconciliation. Parsed statement lines (lib/domain/statement)
 * are matched against the ledger built from email notifications: by reference
 * first, then by date, direction and amount. Everything is pure and
 * deterministic; the result is stored so the officer can come back to it.
 */

import type { Kobo, Transaction } from './types';
import type { LedgerEntry } from './ledger';
import { signed, watDate } from './ledger';
import type { StatementLine } from './statement';

// The CSV reading used to live here; re-exported so existing imports keep working.
export { parseStatementAmount, parseStatementCsv, parseStatementDate, readCsv } from './statement';
export type { StatementLine, StatementParse } from './statement';

export interface MatchedLine {
  line: StatementLine;
  transactionId: string;
  reference: string;
}

export interface MismatchedLine {
  line: StatementLine;
  transactionId: string;
  reference: string;
  ledgerKobo: Kobo;
  ledgerDirection: 'credit' | 'debit';
}

export interface ReconciliationResult {
  periodFrom: string | null;
  periodTo: string | null;
  matched: MatchedLine[];
  /** Same reference, different amount or direction. */
  mismatched: MismatchedLine[];
  /** On the statement, not in the ledger. */
  statementOnly: StatementLine[];
  /** In the ledger inside the statement period, not on the statement. */
  ledgerOnly: Transaction[];
  /** The balance the statement implies before its first line, if it states balances. */
  statementOpeningKobo: Kobo | null;
  /** The running estimate just before the statement period. */
  ledgerOpeningKobo: Kobo;
  openingDifferenceKobo: Kobo | null;
  /** The last balance the statement states, if it states any. */
  statementClosingKobo: Kobo | null;
  /** The running estimate at the end of the statement period. */
  ledgerClosingKobo: Kobo;
  differenceKobo: Kobo | null;
}

const key = (direction: string, date: string, amount: number) => `${direction}:${date}:${amount}`;

/**
 * Two passes. Pass 1: exact reference match, case-insensitive; a ledger
 * entry is consumed at most once, and a reference hit whose amount or
 * direction differs lands in `mismatched` so the officer sees both sides.
 * Pass 2: one-to-one date + amount + direction match for lines with no
 * reference hit; among equal-shape candidates the first unused one is taken,
 * which keeps matching one-to-one even when twins exist.
 *
 * `openingBalanceKobo` is the account's configured opening balance; when the
 * caller does not supply it, the first ledger entry's balance-before stands in.
 */
export function reconcileStatement(lines: StatementLine[], entries: LedgerEntry[], openingBalanceKobo?: Kobo): ReconciliationResult {
  const opening = openingBalanceKobo ?? entries[0]?.balanceBeforeKobo ?? 0;
  const dates = lines.map((l) => l.date).sort();
  const periodFrom = dates[0] ?? null;
  const periodTo = dates.at(-1) ?? null;
  const byRef = new Map<string, LedgerEntry>();
  for (const e of entries) byRef.set(e.transaction.reference.toUpperCase(), e);
  const byShape = new Map<string, LedgerEntry[]>();
  for (const e of entries) {
    const k = key(e.transaction.direction, watDate(e.transaction.occurredAt), e.transaction.amountKobo);
    byShape.set(k, [...(byShape.get(k) ?? []), e]);
  }
  const used = new Set<string>();
  const matched: MatchedLine[] = [];
  const mismatched: MismatchedLine[] = [];
  const statementOnly: StatementLine[] = [];

  for (const line of [...lines].sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line)) {
    const ref = line.reference.toUpperCase();
    const byReference = ref ? byRef.get(ref) : undefined;
    if (byReference && !used.has(byReference.transaction.id)) {
      used.add(byReference.transaction.id);
      const t = byReference.transaction;
      if (t.amountKobo === line.amountKobo && t.direction === line.direction) matched.push({ line, transactionId: t.id, reference: t.reference });
      else mismatched.push({ line, transactionId: t.id, reference: t.reference, ledgerKobo: t.amountKobo, ledgerDirection: t.direction });
      continue;
    }
    const candidates = (byShape.get(key(line.direction, line.date, line.amountKobo)) ?? []).filter((e) => !used.has(e.transaction.id));
    if (candidates.length > 0) {
      const e = candidates[0];
      used.add(e.transaction.id);
      matched.push({ line, transactionId: e.transaction.id, reference: e.transaction.reference });
      continue;
    }
    statementOnly.push(line);
  }

  const inPeriod = entries.filter((e) => {
    const d = watDate(e.transaction.occurredAt);
    return (!periodFrom || d >= periodFrom) && (!periodTo || d <= periodTo);
  });
  const ledgerOnly = inPeriod.filter((e) => !used.has(e.transaction.id)).map((e) => e.transaction);

  const closingEntry = [...entries].filter((e) => !periodTo || watDate(e.transaction.occurredAt) <= periodTo).at(-1);
  const ledgerClosingKobo = closingEntry ? closingEntry.balanceAfterKobo : opening;
  const openingEntry = periodFrom ? [...entries].filter((e) => watDate(e.transaction.occurredAt) < periodFrom).at(-1) : undefined;
  const ledgerOpeningKobo = openingEntry ? openingEntry.balanceAfterKobo : opening;

  const withBalance = [...lines].filter((l) => l.balanceKobo !== null).sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line);
  const statementClosingKobo = withBalance.at(-1)?.balanceKobo ?? null;
  const firstWithBalance = withBalance[0];
  const statementOpeningKobo = firstWithBalance ? firstWithBalance.balanceKobo! - signed(firstWithBalance.direction, firstWithBalance.amountKobo) : null;
  return {
    periodFrom,
    periodTo,
    matched,
    mismatched,
    statementOnly,
    ledgerOnly,
    statementOpeningKobo,
    ledgerOpeningKobo,
    openingDifferenceKobo: statementOpeningKobo === null ? null : statementOpeningKobo - ledgerOpeningKobo,
    statementClosingKobo,
    ledgerClosingKobo,
    differenceKobo: statementClosingKobo === null ? null : statementClosingKobo - ledgerClosingKobo,
  };
}
