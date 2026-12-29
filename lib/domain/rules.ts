/**
 * Risk rules. Each is a pure function over a company's ordered ledger that
 * returns alert candidates with a stable fingerprint, so re-running the rules
 * after every import is idempotent: the application layer raises an alert
 * only for fingerprints it has not seen before.
 */

import type { LedgerEntry } from './ledger';
import { dateRange, watDate } from './ledger';
import { loanSchedule } from './loans';
import { DEFAULT_RULE_SETTINGS, type AlertCandidate, type AlertRule, type BankAccount, type Company, type Kobo, type RuleSettings, type Transaction, type LoanFacility } from './types';

export { DEFAULT_RULE_SETTINGS };
export type { RuleSettings };

export interface CompanyLedger {
  company: Company;
  accounts: { account: BankAccount; entries: LedgerEntry[] }[];
  /** Loan facilities to monitor; absent when the caller has none to offer. */
  loans?: LoanFacility[];
}

/** The company's overrides on top of the defaults, with nonsense values clamped. */
export function effectiveSettings(company: Pick<Company, 'ruleSettings'>): RuleSettings {
  const s = { ...DEFAULT_RULE_SETTINGS, ...(company.ruleSettings ?? {}) };
  return {
    negativeCashFlowDays: Math.max(2, Math.round(s.negativeCashFlowDays)),
    concentrationShare: Math.min(1, Math.max(0.05, s.concentrationShare)),
    concentrationMinDebits: Math.max(1, Math.round(s.concentrationMinDebits)),
    windowDays: Math.max(1, Math.round(s.windowDays)),
    inflowDropShare: Math.min(1, Math.max(0.05, s.inflowDropShare)),
    outflowSpikeMultiplier: Math.max(1.1, s.outflowSpikeMultiplier),
    frequencyZ: Math.max(0.5, s.frequencyZ),
    deviationZ: Math.max(0.5, s.deviationZ),
    deviationMinSamples: Math.max(3, Math.round(s.deviationMinSamples)),
  };
}

const naira = (kobo: Kobo) => `₦${(kobo / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

const allTransactions = (ledger: CompanyLedger): Transaction[] => ledger.accounts.flatMap(({ entries }) => entries.map((e) => e.transaction));

/** Outgoing transfers strictly above the company's configured threshold. */
export function largeOutgoingTransfers({ company, accounts }: CompanyLedger): AlertCandidate[] {
  const out: AlertCandidate[] = [];
  for (const { account, entries } of accounts) {
    for (const { transaction: t, balanceAfterKobo } of entries) {
      if (t.direction !== 'debit' || t.amountKobo <= company.largeTransferThresholdKobo) continue;
      out.push({
        companyId: company.id,
        accountId: account.id,
        rule: 'large_outgoing_transfer',
        severity: t.amountKobo >= company.largeTransferThresholdKobo * 2 ? 'high' : 'medium',
        message: `${naira(t.amountKobo)} debit${t.counterparty ? ` to ${t.counterparty}` : ''} (ref ${t.reference}) exceeds the ${naira(company.largeTransferThresholdKobo)} threshold.`,
        data: { amountKobo: t.amountKobo, thresholdKobo: company.largeTransferThresholdKobo, reference: t.reference, counterparty: t.counterparty, occurredAt: t.occurredAt, balanceAfterKobo },
        transactionIds: [t.id],
        fingerprint: `large_outgoing_transfer:${t.bank}:${t.accountSuffix}:${t.reference}`,
      });
    }
  }
  return out;
}

/**
 * One alert per episode: the estimated balance crosses below the liquidity
 * floor and stays there until a credit lifts it back. The fingerprint is the
 * transaction that opened the episode.
 */
export function lowLiquidityEpisodes({ company, accounts }: CompanyLedger): AlertCandidate[] {
  const out: AlertCandidate[] = [];
  const floor = company.liquidityFloorKobo;
  for (const { account, entries } of accounts) {
    let episode: { entries: LedgerEntry[]; lowest: Kobo } | null = null;
    const close = (recovered: LedgerEntry | null) => {
      if (!episode) return;
      const first = episode.entries[0];
      const lowest = episode.lowest;
      out.push({
        companyId: company.id,
        accountId: account.id,
        rule: 'low_liquidity',
        severity: lowest < 0 || lowest < floor / 2 ? 'high' : 'medium',
        message: `Estimated balance fell to ${naira(first.balanceAfterKobo)} after ${first.transaction.reference}, below the ${naira(floor)} floor${recovered ? `; recovered after ${recovered.transaction.reference}` : '; not yet recovered'}.`,
        data: {
          floorKobo: floor,
          balanceAtCrossingKobo: first.balanceAfterKobo,
          lowestBalanceKobo: lowest,
          startedAt: first.transaction.occurredAt,
          recoveredAt: recovered?.transaction.occurredAt ?? null,
          transactionsBelowFloor: episode.entries.length,
        },
        transactionIds: [...episode.entries.map((e) => e.transaction.id), ...(recovered ? [recovered.transaction.id] : [])],
        fingerprint: `low_liquidity:${first.transaction.bank}:${first.transaction.accountSuffix}:${first.transaction.reference}`,
      });
      episode = null;
    };
    for (const entry of entries) {
      if (entry.balanceAfterKobo < floor) {
        if (episode) {
          episode.entries.push(entry);
          episode.lowest = Math.min(episode.lowest, entry.balanceAfterKobo);
        } else {
          episode = { entries: [entry], lowest: entry.balanceAfterKobo };
        }
      } else if (episode) {
        close(entry);
      }
    }
    close(null);
  }
  return out;
}

interface DayBucket {
  net: Kobo;
  inflows: Kobo;
  outflows: Kobo;
  ids: string[];
}

function byDay(ledger: CompanyLedger): Map<string, DayBucket> {
  const map = new Map<string, DayBucket>();
  for (const t of allTransactions(ledger)) {
    const day = watDate(t.occurredAt);
    const cur = map.get(day) ?? { net: 0, inflows: 0, outflows: 0, ids: [] };
    if (t.direction === 'credit') {
      cur.inflows += t.amountKobo;
      cur.net += t.amountKobo;
    } else {
      cur.outflows += t.amountKobo;
      cur.net -= t.amountKobo;
    }
    cur.ids.push(t.id);
    map.set(day, cur);
  }
  return map;
}

/** Net outflow on N or more consecutive calendar days of activity. */
export function persistentNegativeCashFlow(ledger: CompanyLedger, settings = DEFAULT_RULE_SETTINGS): AlertCandidate[] {
  const { company } = ledger;
  const days = byDay(ledger);
  const sorted = [...days.keys()].sort();
  const out: AlertCandidate[] = [];
  let streak: string[] = [];
  const flush = () => {
    if (streak.length >= settings.negativeCashFlowDays) {
      const total = streak.reduce((n, d) => n + days.get(d)!.net, 0);
      out.push({
        companyId: company.id,
        accountId: null,
        rule: 'persistent_negative_cash_flow',
        severity: streak.length >= settings.negativeCashFlowDays * 2 ? 'high' : 'medium',
        message: `Net cash outflow of ${naira(-total)} over ${streak.length} consecutive days (${streak[0]} to ${streak.at(-1)}).`,
        data: { days: streak.length, from: streak[0], to: streak.at(-1) ?? null, netKobo: total },
        transactionIds: streak.flatMap((d) => days.get(d)!.ids),
        fingerprint: `persistent_negative_cash_flow:${company.id}:${streak[0]}`,
      });
    }
    streak = [];
  };
  for (const day of sorted) {
    const prev = streak.at(-1);
    const consecutive = !prev || Date.parse(day) - Date.parse(prev) === 86_400_000;
    if (days.get(day)!.net < 0 && consecutive) streak.push(day);
    else {
      flush();
      if (days.get(day)!.net < 0) streak = [day];
    }
  }
  flush();
  return out;
}

/** One counterparty receiving more than the configured share of all outflows. */
export function counterpartyConcentration(ledger: CompanyLedger, settings = DEFAULT_RULE_SETTINGS): AlertCandidate[] {
  const { company } = ledger;
  const debits = allTransactions(ledger).filter((t) => t.direction === 'debit');
  const total = debits.reduce((n, t) => n + t.amountKobo, 0);
  if (total === 0) return [];
  const byParty = new Map<string, { label: string; amount: Kobo; ids: string[] }>();
  for (const t of debits) {
    const label = (t.counterparty ?? t.description).trim();
    const key = label.toLowerCase();
    const cur = byParty.get(key) ?? { label, amount: 0, ids: [] };
    cur.amount += t.amountKobo;
    cur.ids.push(t.id);
    byParty.set(key, cur);
  }
  const out: AlertCandidate[] = [];
  for (const [key, p] of byParty) {
    const share = p.amount / total;
    if (share <= settings.concentrationShare || p.ids.length < settings.concentrationMinDebits) continue;
    out.push({
      companyId: company.id,
      accountId: null,
      rule: 'counterparty_concentration',
      severity: 'low',
      message: `${Math.round(share * 100)}% of outflows (${naira(p.amount)} across ${p.ids.length} payments) went to ${p.label}.`,
      data: { counterparty: p.label, share, amountKobo: p.amount, payments: p.ids.length, totalOutflowsKobo: total },
      transactionIds: p.ids,
      fingerprint: `counterparty_concentration:${company.id}:${key}`,
    });
  }
  return out;
}

/** Sum of a day bucket field over a list of dates. */
const sumDays = (days: Map<string, DayBucket>, dates: string[], pick: (b: DayBucket) => number) => dates.reduce((n, d) => n + (days.has(d) ? pick(days.get(d)!) : 0), 0);
const idsOf = (days: Map<string, DayBucket>, dates: string[]) => dates.flatMap((d) => days.get(d)?.ids ?? []);

/** Windows of `windowDays` calendar days over the company's activity span, oldest first. */
function windows(ledger: CompanyLedger, windowDays: number): string[][] {
  const dates = [...byDay(ledger).keys()].sort();
  if (dates.length === 0) return [];
  const all = dateRange(dates[0], dates.at(-1)!);
  const out: string[][] = [];
  for (let i = 0; i + windowDays <= all.length; i += windowDays) out.push(all.slice(i, i + windowDays));
  return out;
}

/** Inflows in a window fell by at least the configured share versus the window before it. */
export function inflowDrop(ledger: CompanyLedger, settings = DEFAULT_RULE_SETTINGS): AlertCandidate[] {
  const { company } = ledger;
  const days = byDay(ledger);
  const ws = windows(ledger, settings.windowDays);
  const out: AlertCandidate[] = [];
  for (let i = 1; i < ws.length; i++) {
    const prior = sumDays(days, ws[i - 1], (b) => b.inflows);
    const now = sumDays(days, ws[i], (b) => b.inflows);
    if (prior === 0) continue;
    const drop = (prior - now) / prior;
    if (drop < settings.inflowDropShare) continue;
    out.push({
      companyId: company.id,
      accountId: null,
      rule: 'inflow_drop',
      severity: drop >= 0.8 ? 'high' : 'medium',
      message: `Inflows fell ${Math.round(drop * 100)}% to ${naira(now)} over ${ws[i][0]} to ${ws[i].at(-1)} (prior ${settings.windowDays} days: ${naira(prior)}).`,
      data: { from: ws[i][0], to: ws[i].at(-1) ?? null, inflowsKobo: now, priorInflowsKobo: prior, dropShare: drop, windowDays: settings.windowDays },
      transactionIds: [...idsOf(days, ws[i - 1]), ...idsOf(days, ws[i])],
      fingerprint: `inflow_drop:${company.id}:${ws[i][0]}`,
    });
  }
  return out;
}

/** Outflows in a window exceeded the prior window by the configured multiplier. */
export function outflowSpike(ledger: CompanyLedger, settings = DEFAULT_RULE_SETTINGS): AlertCandidate[] {
  const { company } = ledger;
  const days = byDay(ledger);
  const ws = windows(ledger, settings.windowDays);
  const out: AlertCandidate[] = [];
  for (let i = 1; i < ws.length; i++) {
    const prior = sumDays(days, ws[i - 1], (b) => b.outflows);
    const now = sumDays(days, ws[i], (b) => b.outflows);
    if (prior === 0 || now < prior * settings.outflowSpikeMultiplier) continue;
    const ratio = now / prior;
    out.push({
      companyId: company.id,
      accountId: null,
      rule: 'outflow_spike',
      severity: ratio >= settings.outflowSpikeMultiplier * 2 ? 'high' : 'medium',
      message: `Outflows rose ${ratio.toFixed(1)}× to ${naira(now)} over ${ws[i][0]} to ${ws[i].at(-1)} (prior ${settings.windowDays} days: ${naira(prior)}).`,
      data: { from: ws[i][0], to: ws[i].at(-1) ?? null, outflowsKobo: now, priorOutflowsKobo: prior, ratio, windowDays: settings.windowDays },
      transactionIds: idsOf(days, ws[i]),
      fingerprint: `outflow_spike:${company.id}:${ws[i][0]}`,
    });
  }
  return out;
}

function meanAndStdDev(values: number[]): { mean: number; sd: number } {
  if (values.length === 0) return { mean: 0, sd: 0 };
  const mean = values.reduce((n, v) => n + v, 0) / values.length;
  const sd = Math.sqrt(values.reduce((n, v) => n + (v - mean) ** 2, 0) / values.length);
  return { mean, sd };
}

/** A day with far more transactions than the company's usual daily count. */
export function unusualFrequency(ledger: CompanyLedger, settings = DEFAULT_RULE_SETTINGS): AlertCandidate[] {
  const { company } = ledger;
  const days = byDay(ledger);
  if (days.size < 5) return [];
  const counts = [...days.values()].map((b) => b.ids.length);
  const { mean, sd } = meanAndStdDev(counts);
  if (sd === 0) return [];
  const out: AlertCandidate[] = [];
  for (const [day, b] of days) {
    const z = (b.ids.length - mean) / sd;
    if (z < settings.frequencyZ) continue;
    out.push({
      companyId: company.id,
      accountId: null,
      rule: 'unusual_frequency',
      severity: z >= settings.frequencyZ * 1.5 ? 'medium' : 'low',
      message: `${b.ids.length} transactions on ${day} against a usual ${mean.toFixed(1)} per day (${z.toFixed(1)} standard deviations above).`,
      data: { from: day, count: b.ids.length, meanPerDay: Number(mean.toFixed(2)), zScore: Number(z.toFixed(2)) },
      transactionIds: b.ids,
      fingerprint: `unusual_frequency:${company.id}:${day}`,
    });
  }
  return out;
}

/** A debit far larger than the company's historical debits (deviation from behaviour), below the hard threshold. */
export function behaviourDeviation(ledger: CompanyLedger, settings = DEFAULT_RULE_SETTINGS): AlertCandidate[] {
  const { company } = ledger;
  const debits = allTransactions(ledger)
    .filter((t) => t.direction === 'debit')
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
  if (debits.length < settings.deviationMinSamples) return [];
  const out: AlertCandidate[] = [];
  for (let i = settings.deviationMinSamples; i < debits.length; i++) {
    const history = debits.slice(0, i).map((t) => t.amountKobo);
    const { mean, sd } = meanAndStdDev(history);
    if (sd === 0) continue;
    const t = debits[i];
    const z = (t.amountKobo - mean) / sd;
    if (z < settings.deviationZ || t.amountKobo > company.largeTransferThresholdKobo) continue;
    out.push({
      companyId: company.id,
      accountId: t.accountId,
      rule: 'behaviour_deviation',
      severity: 'medium',
      message: `${naira(t.amountKobo)} debit${t.counterparty ? ` to ${t.counterparty}` : ''} (ref ${t.reference}) is ${z.toFixed(1)} standard deviations above the company's usual debit of ${naira(Math.round(mean))}.`,
      data: { amountKobo: t.amountKobo, reference: t.reference, counterparty: t.counterparty, meanDebitKobo: Math.round(mean), zScore: Number(z.toFixed(2)), occurredAt: t.occurredAt },
      transactionIds: [t.id],
      fingerprint: `behaviour_deviation:${t.bank}:${t.accountSuffix}:${t.reference}`,
    });
  }
  return out;
}

/**
 * One alert per instalment that passed its grace period with nothing paid,
 * judged as of the date the caller supplies (the application layer passes the
 * injected clock's date, so the domain stays pure). Fingerprints are built
 * from the company, the loan and the due date, so two facilities due on the
 * same day never collide, re-running the rules after every import or nightly
 * is idempotent, and a later matched repayment removes the candidate, which
 * lets the app layer auto-resolve the alert. Severity is medium for a single
 * miss and high from the second consecutive miss on.
 */
export function repaymentMissed(ledger: CompanyLedger, asOf: string): AlertCandidate[] {
  const { company, loans } = ledger;
  if (!loans || loans.length === 0) return [];
  const txns = allTransactions(ledger);
  const out: AlertCandidate[] = [];
  for (const loan of loans) {
    const schedule = loanSchedule(loan, txns, asOf, loans);
    let run = 0;
    for (const x of schedule.instalments) {
      if (x.status !== 'missed') {
        run = 0;
        continue;
      }
      run++;
      out.push({
        companyId: company.id,
        accountId: null,
        rule: 'repayment_missed',
        severity: run >= 2 ? 'high' : 'medium',
        message: `Instalment ${x.n} of ${naira(loan.instalmentKobo)} to ${loan.lender} (ref ${loan.reference}) was due ${x.dueDate}; no matching repayment was detected within ${loan.graceDays} grace days.`,
        data: { loanId: loan.id, lender: loan.lender, reference: loan.reference, dueDate: x.dueDate, instalment: x.n, instalmentKobo: loan.instalmentKobo, paidKobo: x.paidKobo, graceDays: loan.graceDays, consecutiveMissed: run, asOf },
        transactionIds: x.refs,
        fingerprint: `repayment_missed:${company.id}:${loan.id}:${x.dueDate}`,
      });
    }
  }
  return out;
}

/**
 * Every rule, in the order alerts are listed. Settings come from the company
 * unless overridden. The repayment rule needs to know what day it is, so it
 * only runs when the caller passes `asOf` (YYYY-MM-DD); existing callers
 * without it are unaffected.
 */
export function evaluateRules(ledger: CompanyLedger, settings: RuleSettings = effectiveSettings(ledger.company), asOf?: string): AlertCandidate[] {
  return [
    ...largeOutgoingTransfers(ledger),
    ...lowLiquidityEpisodes(ledger),
    ...persistentNegativeCashFlow(ledger, settings),
    ...counterpartyConcentration(ledger, settings),
    ...inflowDrop(ledger, settings),
    ...outflowSpike(ledger, settings),
    ...unusualFrequency(ledger, settings),
    ...behaviourDeviation(ledger, settings),
    ...(asOf ? repaymentMissed(ledger, asOf) : []),
  ];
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
