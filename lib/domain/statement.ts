/**
 * Bank statement CSV parsing. Pure and framework-free: a lenient header
 * mapper (Date, Description, Reference, Debit/Credit or Amount plus Type,
 * Balance) over a minimal RFC 4180 reader. Amounts are integer kobo end to
 * end, parsed with string arithmetic so large naira values never drift
 * through float multiplication. Slash and dash dates read day first
 * (DD/MM/YYYY, the Nigerian convention); a US-format statement with days
 * at or under 12 would mis-read silently, so prefer ISO dates in exports.
 */

import type { Kobo } from './types';

export interface StatementLine {
  /** 1-based line number in the file (header excluded). */
  line: number;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  reference: string;
  direction: 'credit' | 'debit';
  amountKobo: Kobo;
  balanceKobo: Kobo | null;
}

export interface StatementParse {
  lines: StatementLine[];
  /** Rows that could not be read, with the reason. */
  issues: string[];
}

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, CRLF or LF. */
export function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

const HEADERS: Record<string, string[]> = {
  date: ['date', 'value date', 'transaction date', 'txn date', 'posted'],
  description: ['description', 'narration', 'details', 'particulars', 'remarks'],
  reference: ['reference', 'ref', 'txn id', 'transaction id', 'ref no', 'reference no'],
  debit: ['debit', 'withdrawal', 'withdrawals', 'dr', 'money out', 'paid out'],
  credit: ['credit', 'deposit', 'deposits', 'cr', 'money in', 'paid in'],
  amount: ['amount'],
  type: ['type', 'dr/cr', 'direction'],
  balance: ['balance', 'running balance', 'closing balance'],
};

function findColumns(header: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const norm = header.map((h) => h.trim().toLowerCase().replace(/[^a-z/ ]/g, ''));
  for (const [key, names] of Object.entries(HEADERS)) {
    const idx = norm.findIndex((h) => names.includes(h));
    if (idx >= 0) out[key] = idx;
  }
  return out;
}

/**
 * "1,250,000.00", "₦1,250,000", "(1,250.00)" → kobo; null when unreadable.
 * Integer-safe: the naira and kobo digits are combined with integer
 * arithmetic (never `naira * 100` on a float), rounding half up on the
 * third fraction digit.
 */
export function parseStatementAmount(raw: string): Kobo | null {
  const s = raw.trim();
  if (!s || s === '-') return null;
  // The sign can sit after a currency token ("₦-1,250.00", "NGN -1,250.00"),
  // so look for a minus anywhere before the first digit, not only at the start.
  const firstDigit = s.search(/\d/);
  const negative = /^\(.*\)$/.test(s) || (firstDigit < 0 ? s : s.slice(0, firstDigit)).includes('-');
  const digits = s.replace(/[^\d.]/g, '');
  if (!digits || digits === '.') return null;
  const parts = digits.split('.');
  if (parts.length > 2) return null;
  const [whole = '', fraction = ''] = parts;
  const wholeNaira = Number(whole || '0');
  if (!Number.isSafeInteger(wholeNaira)) return null;
  const f = `${fraction}000`.slice(0, 3);
  let kobo = wholeNaira * 100 + Number(f.slice(0, 2));
  if (Number(f[2]) >= 5) kobo += 1;
  return negative ? -kobo : kobo;
}

/** YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY or "31 Dec 2026" → YYYY-MM-DD; null when unreadable. */
export function parseStatementDate(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const t = Date.parse(`${s} UTC`);
  if (!Number.isNaN(t)) return new Date(t).toISOString().slice(0, 10);
  return null;
}

/** Reads a statement export. Tolerant of column names and amount layouts a bank is likely to use. */
export function parseStatementCsv(text: string): StatementParse {
  const rows = readCsv(text);
  const issues: string[] = [];
  if (rows.length < 2) return { lines: [], issues: ['The file has no data rows.'] };
  const cols = findColumns(rows[0]);
  if (cols.date === undefined) return { lines: [], issues: ['No date column was found (expected a header such as "Date" or "Value date").'] };
  const hasSplit = cols.debit !== undefined || cols.credit !== undefined;
  if (!hasSplit && cols.amount === undefined) return { lines: [], issues: ['No amount columns were found (expected "Debit"/"Credit" or "Amount").'] };
  const lines: StatementLine[] = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 1;
    const cell = (k: string) => (cols[k] === undefined ? '' : (r[cols[k]] ?? ''));
    const date = parseStatementDate(cell('date'));
    if (!date) {
      issues.push(`Line ${line}: unreadable date "${cell('date')}".`);
      return;
    }
    let direction: 'credit' | 'debit' | null = null;
    let amountKobo: Kobo | null = null;
    if (hasSplit) {
      const debit = parseStatementAmount(cell('debit'));
      const credit = parseStatementAmount(cell('credit'));
      if (debit && debit !== 0) {
        direction = 'debit';
        amountKobo = Math.abs(debit);
      } else if (credit && credit !== 0) {
        direction = 'credit';
        amountKobo = Math.abs(credit);
      }
    } else {
      const amount = parseStatementAmount(cell('amount'));
      const type = cell('type').trim().toLowerCase();
      if (amount !== null && amount !== 0) {
        direction = type.startsWith('cr') || type === 'credit' ? 'credit' : type.startsWith('d') ? 'debit' : amount < 0 ? 'debit' : 'credit';
        amountKobo = Math.abs(amount);
      }
    }
    if (!direction || !amountKobo) {
      issues.push(`Line ${line}: no debit or credit amount.`);
      return;
    }
    const balance = cols.balance === undefined ? null : parseStatementAmount(cell('balance'));
    lines.push({ line, date, description: cell('description').trim(), reference: cell('reference').trim(), direction, amountKobo, balanceKobo: balance });
  });
  return { lines, issues };
}
