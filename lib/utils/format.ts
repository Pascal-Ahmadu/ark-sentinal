/**
 * Display formatters shared by every portal. Money formatting lives in
 * ./money. Dates are shown in West Africa Time, the zone the banks print.
 */

import type { AlertRule, BankCode, ExceptionReason } from '@/lib/domain/types';
import { BANK_LABEL } from '@/lib/domain/types';

export const BUSINESS_TIMEZONE = 'Africa/Lagos';

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: BUSINESS_TIMEZONE });
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: BUSINESS_TIMEZONE });
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: BUSINESS_TIMEZONE });
const shortDayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const numberFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** ISO date or timestamp → "23 Dec 2026" (WAT). */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Not set';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+01:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : dateFmt.format(d);
}

/** ISO timestamp → "23 Dec 2026, 12:00 WAT". */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not set';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${dateTimeFmt.format(d)} WAT`;
}

/** ISO timestamp → "12:00 WAT". */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${timeFmt.format(d)} WAT`;
}

/** YYYY-MM-DD → "23 Dec" for chart axes. */
export function formatShortDay(date: string): string {
  return shortDayFmt.format(new Date(`${date}T00:00:00Z`));
}

/** Fraction → "20%" or "-4.3%". */
export function formatPercent(fraction: number | null | undefined, digits = 1): string {
  if (fraction === null || fraction === undefined) return 'Not available';
  return `${Number((fraction * 100).toFixed(digits))}%`;
}

export function formatNumber(n: number | null | undefined): string {
  return n === null || n === undefined ? 'Not available' : numberFmt.format(n);
}

export const RULE_LABEL: Record<AlertRule, string> = {
  low_liquidity: 'Low liquidity',
  large_outgoing_transfer: 'Large outgoing transfer',
  persistent_negative_cash_flow: 'Persistent negative cash flow',
  counterparty_concentration: 'Counterparty concentration',
  inflow_drop: 'Inflow reduction',
  outflow_spike: 'Outflow spike',
  unusual_frequency: 'Unusual transaction frequency',
  behaviour_deviation: 'Deviation from usual behaviour',
  repayment_missed: 'Missed loan repayment',
};

export const RULE_DESCRIPTION: Record<AlertRule, string> = {
  low_liquidity: 'The estimated balance fell below the company’s configured liquidity floor.',
  large_outgoing_transfer: 'A single debit exceeded the company’s configured large-transfer threshold.',
  persistent_negative_cash_flow: 'Net cash outflow on three or more consecutive days of activity.',
  counterparty_concentration: 'More than the configured share of outflows went to one counterparty.',
  inflow_drop: 'Inflows over a window fell sharply against the window before it.',
  outflow_spike: 'Outflows over a window were a multiple of the window before it.',
  unusual_frequency: 'A day carried far more transactions than the company’s usual daily count.',
  behaviour_deviation: 'A debit was far larger than the company’s historical debits, though under the hard threshold.',
  repayment_missed: 'A loan instalment passed its due date and grace period with no matching repayment debit in the register.',
};

export const REASON_LABEL: Record<ExceptionReason, string> = {
  duplicate: 'Duplicate',
  not_a_transaction: 'Not a transaction',
  unreadable_amount: 'Unreadable amount',
  failed_attempt: 'Failed attempt',
  unknown_account: 'Unknown account',
  missing_reference: 'Missing reference',
  invalid_date: 'Invalid date',
  unparseable: 'Could not parse',
};

export const bankLabel = (bank: BankCode) => BANK_LABEL[bank];

export const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** Bytes → "1.2 MB" or "640 KB". */
export const formatBytes = (n: number): string => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** "32s", "4m 05s" for import durations. */
export function formatDuration(fromIso: string, toIso: string | null): string {
  if (!toIso) return 'In progress';
  const s = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}
