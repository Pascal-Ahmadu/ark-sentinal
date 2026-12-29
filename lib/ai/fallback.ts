/**
 * Deterministic narratives used when no model is configured (or a call
 * fails). Built from the same figures the context packs carry, with real
 * references, so the UI and the guard treat them exactly like model output.
 * They are labelled as rule-based wherever they are shown.
 */

import type { AlertView, CompanyView, PortfolioSummary, TransactionView } from '@/lib/app/contract';
import type { Forecast } from '@/lib/domain/forecast';
import { RULE_LABEL } from '@/lib/domain/rules';
import type { InsightOutput } from './schema';

export const FALLBACK_MODEL = 'rules-based (no model configured)';

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-US')}`;

export function fallbackCompanySummary(view: CompanyView, transactions: TransactionView[], forecast: Forecast | null): InsightOutput {
  const c = view.company;
  const txns = transactions.map((v) => v.transaction);
  const largestDebit = [...txns].filter((t) => t.direction === 'debit').sort((a, b) => b.amountKobo - a.amountKobo)[0];
  const largestCredit = [...txns].filter((t) => t.direction === 'credit').sort((a, b) => b.amountKobo - a.amountKobo)[0];
  const open = view.alerts.filter((a) => a.status !== 'resolved');
  const observations: InsightOutput['observations'] = [
    {
      kind: 'summary',
      severity: null,
      claim: `${c.name} holds an estimated ${naira(view.estimatedBalanceKobo)} against a ${naira(c.liquidityFloorKobo)} liquidity floor, after inflows of ${naira(view.flows.inflowsKobo)} and outflows of ${naira(view.flows.outflowsKobo)} (net ${naira(view.flows.netKobo)}).`,
      transaction_refs: [],
      confidence: 1,
    },
  ];
  if (largestDebit) observations.push({ kind: 'anomaly', severity: largestDebit.amountKobo > c.largeTransferThresholdKobo ? 'high' : 'low', claim: `The largest outflow was ${naira(largestDebit.amountKobo)} (${largestDebit.reference}${largestDebit.counterparty ? ` to ${largestDebit.counterparty}` : ''}).`, transaction_refs: [largestDebit.reference], confidence: 1 });
  if (largestCredit) observations.push({ kind: 'trend', severity: null, claim: `The largest inflow was ${naira(largestCredit.amountKobo)} (${largestCredit.reference}${largestCredit.counterparty ? ` from ${largestCredit.counterparty}` : ''}).`, transaction_refs: [largestCredit.reference], confidence: 1 });
  if (view.flows.netKobo < 0) observations.push({ kind: 'trend', severity: 'medium', claim: `Net cash flow over the period is negative at ${naira(view.flows.netKobo)}; outflows exceeded inflows.`, transaction_refs: [], confidence: 1 });
  if (forecast?.floorBreachDate) observations.push({ kind: 'risk', severity: 'high', claim: `At the recent average of ${naira(forecast.dailyNetKobo)} per day, the projected balance crosses the floor on ${forecast.floorBreachDate}.`, transaction_refs: [], confidence: 0.7 });
  for (const a of open.slice(0, 3)) {
    const ref = typeof a.data.reference === 'string' ? [a.data.reference] : [];
    observations.push({ kind: 'risk', severity: a.severity, claim: `${RULE_LABEL[a.rule]}: ${a.message}`, transaction_refs: ref, confidence: 1 });
  }
  observations.push({ kind: 'recommendation', severity: null, claim: open.length > 0 ? `Review the ${open.length} open alert${open.length === 1 ? '' : 's'}, starting with the highest severity, and record what was verified.` : 'No open alerts; keep the next import on schedule and watch the balance against the floor.', transaction_refs: [], confidence: 1 });
  return { headline: `${c.name}: ${view.belowFloor ? 'below' : 'above'} the liquidity floor with ${open.length} open alert${open.length === 1 ? '' : 's'}`, observations };
}

export function fallbackAlertExplanation(view: AlertView, balances: Map<string, number>): InsightOutput {
  const { alert, company } = view;
  const refs = view.transactions.map((v) => v.transaction.reference);
  const first = view.transactions[0];
  const observations: InsightOutput['observations'] = [
    { kind: 'summary', severity: alert.severity, claim: `${RULE_LABEL[alert.rule]} on ${company.name}: ${alert.message}`, transaction_refs: refs.slice(0, 6), confidence: 1 },
  ];
  if (first) {
    const after = balances.get(first.transaction.id);
    observations.push({ kind: 'anomaly', severity: null, claim: `The first transaction involved is ${first.transaction.reference}, a ${first.transaction.direction} of ${naira(first.transaction.amountKobo)}${after !== undefined ? ` leaving an estimated balance of ${naira(after)}` : ''}.`, transaction_refs: [first.transaction.reference], confidence: 1 });
  }
  observations.push({ kind: 'recommendation', severity: null, claim: alert.rule === 'large_outgoing_transfer' ? 'Confirm the payment with the company’s finance contact and match it to an invoice or contract before resolving.' : alert.rule === 'low_liquidity' ? 'Check whether expected receipts are due and whether the company can meet near-term commitments; consider a liquidity call if the balance stays below the floor.' : 'Verify the pattern with the finance contact and record what explains it before resolving.', transaction_refs: [], confidence: 1 });
  return { headline: `${RULE_LABEL[alert.rule]}: ${alert.severity} severity, ${alert.status}`, observations };
}

export function fallbackPortfolioBriefing(summary: PortfolioSummary): InsightOutput {
  const ranked = [...summary.companies].sort((a, b) => Number(b.belowFloor) - Number(a.belowFloor) || b.openAlerts - a.openAlerts);
  const observations: InsightOutput['observations'] = [
    { kind: 'summary', severity: null, claim: `${summary.companies.length} companies hold an estimated ${naira(summary.estimatedBalanceKobo)} with ${summary.openAlerts} open alerts; portfolio net cash flow is ${naira(summary.flows.netKobo)}.`, transaction_refs: [], confidence: 1 },
    ...ranked.map((c) => ({ kind: 'risk' as const, severity: c.belowFloor ? ('high' as const) : c.openAlerts > 0 ? ('medium' as const) : ('low' as const), claim: `${c.company.name}: estimated ${naira(c.estimatedBalanceKobo)} (${c.belowFloor ? 'below' : 'above'} floor), net ${naira(c.flows.netKobo)}, ${c.openAlerts} open alerts.`, transaction_refs: [], confidence: 1 })),
    { kind: 'recommendation', severity: null, claim: ranked[0] ? `Start with ${ranked[0].company.name}, which carries the most open risk.` : 'No companies to review.', transaction_refs: [], confidence: 1 },
  ];
  return { headline: `${summary.openAlerts} open alerts across ${summary.companies.length} companies`, observations };
}

export function fallbackAnswer(rows: TransactionView[], aggregates: { count: number; inflowsKobo: number; outflowsKobo: number; netKobo: number }): InsightOutput {
  const top = [...rows]
    .sort(
      (a, b) =>
        b.transaction.amountKobo - a.transaction.amountKobo ||
        a.transaction.occurredAt.localeCompare(b.transaction.occurredAt) ||
        a.transaction.reference.localeCompare(b.transaction.reference),
    )
    .slice(0, 3);
  return {
    headline: `${aggregates.count} matching transaction${aggregates.count === 1 ? '' : 's'}`,
    observations: [
      { kind: 'summary', severity: null, claim: `Matching rows total inflows of ${naira(aggregates.inflowsKobo)} and outflows of ${naira(aggregates.outflowsKobo)} (net ${naira(aggregates.netKobo)}).`, transaction_refs: [], confidence: 1 },
      ...top.map((v) => ({ kind: 'anomaly' as const, severity: null, claim: `${v.transaction.direction === 'debit' ? 'Debit' : 'Credit'} of ${naira(v.transaction.amountKobo)} on ${v.transaction.occurredAt.slice(0, 10)}, ${v.transaction.description}.`, transaction_refs: [v.transaction.reference], confidence: 1 })),
    ],
  };
}
