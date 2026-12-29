/**
 * Turns one email into either a transaction candidate, a "not a transaction"
 * verdict, or a rejection with a reason. Pure: no I/O, no registry lookup
 * (whether the account is known is decided by the application layer).
 *
 * Both banks go through the same steps; only the label table differs. A
 * forwarded email is parsed from the forwarded block, with the original
 * sender used to identify the bank.
 */

import type { BankCode, Direction, ExceptionReason, Kobo } from './types';
import { bodyToText } from './email/html';
import type { EmailMessage } from './email/message';
import { parseMailbox } from './email/message';

export interface TransactionCandidate {
  bank: BankCode;
  accountSuffix: string;
  reference: string;
  direction: Direction;
  amountKobo: Kobo;
  /** ISO 8601 UTC. */
  occurredAt: string;
  description: string;
  counterparty: string | null;
  reportedBalanceKobo: Kobo | null;
}

export type Extraction =
  | { kind: 'transaction'; candidate: TransactionCandidate }
  | { kind: 'not_transaction'; message: string }
  | {
      kind: 'rejected';
      reason: Exclude<ExceptionReason, 'duplicate' | 'unknown_account'>;
      message: string;
      bank: BankCode | null;
      accountSuffix: string | null;
      reference: string | null;
    };

interface BankProfile {
  code: BankCode;
  senderDomains: string[];
  /** Phrases in the body that identify the bank when the sender does not. */
  signatures: RegExp[];
  account: RegExp;
  reference: RegExp;
  amount: RegExp;
  date: RegExp;
  description: RegExp;
  reportedBalance: RegExp;
  /** Direction from a label: Bank A prints a type, Bank B prints a verb. */
  direction: (text: string, subject: string) => Direction | null;
}

const line = (label: string) => new RegExp(`^\\s*${label}\\s*:\\s*(.+?)\\s*$`, 'im');

const PROFILES: BankProfile[] = [
  {
    code: 'bank_a',
    senderDomains: ['bank-a.example'],
    signatures: [/Thank you for banking with Bank A/i, /^\s*Narration\s*:/im],
    account: line('Account'),
    reference: line('Reference'),
    amount: line('Amount'),
    date: line('Transaction Date'),
    description: line('Narration'),
    reportedBalance: line('Available Balance'),
    direction: (text, subject) => {
      const type = text.match(line('Transaction Type'))?.[1].toUpperCase();
      if (type?.startsWith('CREDIT')) return 'credit';
      if (type?.startsWith('DEBIT')) return 'debit';
      if (/credit alert/i.test(subject)) return 'credit';
      if (/debit (alert|attempt)/i.test(subject)) return 'debit';
      return null;
    },
  },
  {
    code: 'bank_b',
    senderDomains: ['bank-b.example'],
    signatures: [/Bank B electronic banking service/i, /^\s*Txn ID\s*:/im, /^\s*A\/c No\s*:/im],
    account: line('A/c No'),
    reference: line('Txn ID'),
    amount: /^\s*(?:Withdrawal posted|Deposit received|Amount)\s*:\s*(.+?)\s*$/im,
    date: line('Value Date'),
    description: line('Description'),
    reportedBalance: /^\s*Bal(?:ance)?\s*:\s*(.+?)\s*$/im,
    direction: (text, subject) => {
      if (/^\s*Withdrawal posted\s*:/im.test(text)) return 'debit';
      if (/^\s*Deposit received\s*:/im.test(text)) return 'credit';
      if (/\|\s*CR\s*\|/i.test(subject)) return 'credit';
      if (/\|\s*DR\s*\|/i.test(subject)) return 'debit';
      return null;
    },
  },
];

const FORWARD_MARKER = /-{3,}\s*Forwarded message\s*-{3,}/i;

/** Unwraps a forwarded email: returns the inner body and the original sender when present. */
export function unwrapForward(text: string): { text: string; fromAddress: string | null; forwarded: boolean } {
  const m = text.match(FORWARD_MARKER);
  if (!m || m.index === undefined) return { text, fromAddress: null, forwarded: false };
  const inner = text.slice(m.index + m[0].length).trimStart();
  const from = inner.match(/^\s*From\s*:\s*(.+)$/im)?.[1] ?? null;
  // Strip the quoted header block (From/Date/Subject lines) before the body.
  const body = inner.replace(/^(?:\s*(?:From|Date|Subject|To)\s*:.*\n?)+/i, '').trim();
  return { text: body, fromAddress: from ? parseMailbox(from).address : null, forwarded: true };
}

export function bankFromAddress(address: string): BankCode | null {
  const domain = address.split('@')[1]?.toLowerCase() ?? '';
  return PROFILES.find((p) => p.senderDomains.includes(domain))?.code ?? null;
}

function profileFor(text: string, fromAddress: string): BankProfile | null {
  const bySender = bankFromAddress(fromAddress);
  if (bySender) return PROFILES.find((p) => p.code === bySender)!;
  return PROFILES.find((p) => p.signatures.some((s) => s.test(text))) ?? null;
}

/** "NGN 3,400,000.00" / "₦480,000.00" / "N 1,200" → kobo, or null when unreadable. */
export function parseAmountKobo(raw: string): Kobo | null {
  const m = raw.replace(/\s+/g, ' ').match(/(?:NGN|₦|N)?\s*([0-9][0-9,]*)(?:\.([0-9]{1,2}))?\b/);
  if (!m || !/[0-9]/.test(raw)) return null;
  const naira = Number.parseInt(m[1].replace(/,/g, ''), 10);
  const kobo = m[2] ? Number.parseInt(m[2].padEnd(2, '0'), 10) : 0;
  if (!Number.isFinite(naira)) return null;
  return naira * 100 + kobo;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** West Africa Time is UTC+01:00 all year; the dataset states every time in WAT. */
const WAT_OFFSET_MINUTES = 60;

/** "29-Dec-2026 12:30 WAT" or "29/12/2026 01:35 PM WAT" → ISO 8601 UTC, else null. */
export function parseBankDate(raw: string): string | null {
  const text = raw.trim();
  let y: number, mo: number, d: number, h: number, mi: number;
  let m = text.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (m) {
    d = Number(m[1]);
    mo = MONTHS.indexOf(m[2].toLowerCase());
    y = Number(m[3]);
    h = Number(m[4]);
    mi = Number(m[5]);
    if (mo === -1) return null;
    h = applyMeridiem(h, m[7]);
  } else {
    m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
    if (!m) return null;
    d = Number(m[1]);
    mo = Number(m[2]) - 1;
    y = Number(m[3]);
    h = Number(m[4]);
    mi = Number(m[5]);
    h = applyMeridiem(h, m[7]);
  }
  if (mo < 0 || mo > 11 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const utc = Date.UTC(y, mo, d, h, mi) - WAT_OFFSET_MINUTES * 60_000;
  const check = new Date(Date.UTC(y, mo, d));
  if (check.getUTCMonth() !== mo || check.getUTCDate() !== d) return null;
  return new Date(utc).toISOString();
}

function applyMeridiem(hour: number, meridiem: string | undefined): number {
  if (!meridiem) return hour;
  const pm = meridiem.toUpperCase() === 'PM';
  if (pm && hour < 12) return hour + 12;
  if (!pm && hour === 12) return 0;
  return hour;
}

/** The named party in "Transfer to X" / "Transfer from X"; otherwise null. */
export function counterpartyFromNarration(description: string): string | null {
  const m = description.match(/^\s*(?:transfer|payment|credit|debit)\s+(?:to|from)\s+(.+?)\s*$/i);
  if (m) return m[1].trim();
  // Bank B prints a bare description; treat it as a counterparty only when it names an organisation.
  if (/\b(ltd|limited|plc|inc|co|company|distributors|merchants|partners|buyers|traders|trading|services|suppliers|contractor|logistics)\b/i.test(description)) {
    return description.trim();
  }
  return null;
}

const NOT_A_TRANSACTION = [/has not been (debited|credited)/i, /no transaction is associated/i, /service update/i, /maintenance/i];
/** Only explicit statements count: a narration that happens to contain "failed" is still a posted transaction. */
const FAILED = [/^\s*Status\s*:\s*(FAILED|UNSUCCESSFUL|DECLINED|REVERSED)/im, /no funds were (debited|moved)/i, /transaction (was )?(unsuccessful|declined|failed)/i];

export function extractTransaction(message: EmailMessage): Extraction {
  const outer = bodyToText(message.body, message.contentType);
  const unwrapped = unwrapForward(outer);
  const text = unwrapped.text;
  const fromAddress = unwrapped.fromAddress ?? message.fromAddress;
  const profile = profileFor(text, fromAddress);

  const hasAnyField = PROFILES.some((p) => p.reference.test(text) || p.amount.test(text) || p.account.test(text));
  if (!profile || !hasAnyField) {
    if (NOT_A_TRANSACTION.some((re) => re.test(text) || re.test(message.subject))) {
      return { kind: 'not_transaction', message: `${message.subject || 'Notice'}: no debit or credit.` };
    }
    return {
      kind: 'rejected',
      reason: 'unparseable',
      message: profile ? 'No transaction fields were found in the email.' : 'The sender is not a recognised bank.',
      bank: profile?.code ?? null,
      accountSuffix: null,
      reference: null,
    };
  }

  const accountSuffix = text.match(profile.account)?.[1].replace(/[^0-9]/g, '') || null;
  const reference = text.match(profile.reference)?.[1].trim().toUpperCase() || null;
  const amountRaw = text.match(profile.amount)?.[1] ?? null;
  const amountKobo = amountRaw === null ? null : parseAmountKobo(amountRaw);
  const reject = (reason: Extract<Extraction, { kind: 'rejected' }>['reason'], msg: string): Extraction => ({
    kind: 'rejected',
    reason,
    message: msg,
    bank: profile.code,
    accountSuffix,
    reference,
  });

  if (!reference) return reject('missing_reference', 'The email carries no transaction reference.');
  if (FAILED.some((re) => re.test(text)) || /\b(unsuccessful|failed|declined)\b/i.test(message.subject)) {
    const amountText = amountRaw ? ` of ${amountRaw.trim()}` : '';
    return reject('failed_attempt', `Unsuccessful debit attempt${amountText}; no funds moved, so no balance change.`);
  }
  if (!accountSuffix) return reject('unparseable', 'The email names no account.');
  if (amountKobo === null || amountKobo <= 0) {
    return reject('unreadable_amount', amountRaw ? `Amount "${amountRaw.trim()}" could not be read.` : 'The email states no amount.');
  }
  const direction = profile.direction(text, message.subject);
  if (!direction) return reject('unparseable', 'Could not tell whether the transaction is a credit or a debit.');
  const dateRaw = text.match(profile.date)?.[1] ?? '';
  const occurredAt = parseBankDate(dateRaw);
  if (!occurredAt) return reject('invalid_date', dateRaw ? `Transaction date "${dateRaw}" could not be read.` : 'The email states no transaction date.');

  const description = (text.match(profile.description)?.[1] ?? '').trim();
  const balanceRaw = text.match(profile.reportedBalance)?.[1] ?? null;
  const reportedBalanceKobo = balanceRaw === null ? null : parseAmountKobo(balanceRaw);

  return {
    kind: 'transaction',
    candidate: {
      bank: profile.code,
      accountSuffix,
      reference,
      direction,
      amountKobo,
      occurredAt,
      description,
      counterparty: counterpartyFromNarration(description),
      reportedBalanceKobo,
    },
  };
}
