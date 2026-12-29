/**
 * Context packs: the compact, deterministic text the model sees. Every figure
 * is computed by code first; the pack also carries the set of references and
 * amounts the guard later checks citations against. Raw email bodies are never
 * included, so nothing in an email can instruct the model.
 */

import type { AlertView, CompanyView, CounterpartySummary, PortfolioSummary, TransactionView } from '@/lib/app/contract';
import { CATEGORY_LABEL } from '@/lib/domain/categorise';
import type { Forecast } from '@/lib/domain/forecast';
import { sha256Hex } from '@/lib/domain/email/message';
import type { Alert, Transaction } from '@/lib/domain/types';
import { RULE_LABEL } from '@/lib/domain/rules';

export interface ContextPack {
  text: string;
  /** Bank reference → transaction id, for every transaction in the pack. */
  refs: Map<string, string>;
  /** Every naira amount (whole naira) that appears in the pack. */
  amounts: Set<number>;
  hash: string;
}

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-US')}`;
const day = (iso: string) => iso.slice(0, 10);

function txnLine(t: Transaction, extra = ''): string {
  return `${t.reference} | ${day(t.occurredAt)} | ${t.direction} | ${naira(t.amountKobo)} | ${t.description}${t.counterparty ? ` | cp: ${t.counterparty}` : ''}${t.reportedBalanceKobo !== null ? ` | bank balance ${naira(t.reportedBalanceKobo)}` : ''}${extra}`;
}

function alertLine(a: Alert, companyName?: string): string {
  return `- [${a.severity}] ${companyName ? `${companyName} · ` : ''}${RULE_LABEL[a.rule]} (${a.status}): ${a.message}`;
}

async function finish(lines: string[], txns: Transaction[], extraAmounts: number[]): Promise<ContextPack> {
  const text = lines.join('\n');
  const refs = new Map(txns.map((t) => [t.reference, t.id]));
  const amounts = new Set<number>([...txns.flatMap((t) => [Math.round(t.amountKobo / 100), ...(t.reportedBalanceKobo === null ? [] : [Math.round(t.reportedBalanceKobo / 100)])]), ...extraAmounts.map((k) => Math.abs(Math.round(k / 100)))]);
  return { text, refs, amounts, hash: await sha256Hex(text) };
}

/** A company's position, accounts, alerts and its full transaction list (compact rows). */
export async function companyPack(view: CompanyView, transactions: TransactionView[], forecast: Forecast | null): Promise<ContextPack> {
  const c = view.company;
  const txns = transactions.map((v) => v.transaction);
  const lines = [
    `COMPANY ${c.name} (${c.sector})`,
    `Liquidity floor ${naira(c.liquidityFloorKobo)}; large-transfer threshold ${naira(c.largeTransferThresholdKobo)}.`,
    `Estimated balance now ${naira(view.estimatedBalanceKobo)} (${view.belowFloor ? 'BELOW' : 'above'} floor).`,
    `Period flows: inflows ${naira(view.flows.inflowsKobo)} (${view.flows.credits} credits), outflows ${naira(view.flows.outflowsKobo)} (${view.flows.debits} debits), net ${naira(view.flows.netKobo)}.`,
    ...view.accounts.map(({ account, position }) => `Account ${account.bank} ···${account.accountSuffix}: opening ${naira(account.openingBalanceKobo)}, estimated ${naira(position.estimatedBalanceKobo)}, last reported ${position.lastReportedBalanceKobo === null ? 'none' : naira(position.lastReportedBalanceKobo)}, ${position.mismatchCount} of ${position.reportedCount} reported balances disagree.`),
    '',
    'DAILY SERIES (date | inflows | outflows | net | closing balance)',
    ...view.series.map((p) => `${p.date} | ${naira(p.inflowsKobo)} | ${naira(p.outflowsKobo)} | ${naira(p.netKobo)} | ${naira(p.closingBalanceKobo)}`),
    '',
    ...(forecast && forecast.points.length > 0
      ? [
          `FORECAST (projection of the last ${forecast.lookbackDays} days' average net of ${naira(forecast.dailyNetKobo)}/day): balance on ${forecast.points.at(-1)!.date} about ${naira(forecast.points.at(-1)!.projectedKobo)}; ${forecast.floorBreachDate ? `projected to cross the floor on ${forecast.floorBreachDate}` : 'no projected floor breach in the horizon'}.`,
          '',
        ]
      : []),
    `LOAN FACILITIES (${view.loans.length}; repayments recognised by lender reference in the narration)`,
    ...(view.loans.length === 0
      ? ['- none registered']
      : view.loans.map(({ loan, schedule }) => `- ${loan.lender} (ref ${loan.reference}): ${naira(loan.instalmentKobo)} ${loan.frequency} × ${loan.instalments} from ${loan.firstDueDate}, grace ${loan.graceDays} days; paid ${schedule.paid}, partial ${schedule.partial}, missed ${schedule.missed}; next due ${schedule.nextDue ? `${schedule.nextDue.dueDate} (instalment ${schedule.nextDue.n}, ${schedule.nextDue.status})` : 'none, fully repaid'}; outstanding principal ${naira(schedule.outstandingPrincipalKobo)}.`)),
    '',
    `ALERTS (${view.alerts.filter((a) => a.status !== 'resolved').length} open)`,
    ...view.alerts.slice(0, 40).map((a) => alertLine(a)),
    '',
    `TRANSACTIONS (${txns.length}; ref | date | type | amount | description | counterparty | bank-reported balance)`,
    ...txns.map((t) => txnLine(t)),
  ];
  return finish(lines, txns, [c.liquidityFloorKobo, c.largeTransferThresholdKobo, view.estimatedBalanceKobo, view.flows.inflowsKobo, view.flows.outflowsKobo, view.flows.netKobo, ...view.series.flatMap((p) => [p.inflowsKobo, p.outflowsKobo, p.netKobo, p.closingBalanceKobo]), ...(forecast?.points.flatMap((p) => [p.projectedKobo]) ?? [])]);
}

/** One alert: what fired it, the evidence rows and the balance after each. */
export async function alertPack(view: AlertView, balances: Map<string, number>, companyView: CompanyView): Promise<ContextPack> {
  const { alert, company } = view;
  const txns = view.transactions.map((v) => v.transaction);
  const lines = [
    `ALERT ${RULE_LABEL[alert.rule]} for ${company.name}, severity ${alert.severity}, status ${alert.status}.`,
    `Rule: ${alert.message}`,
    `Facts: ${Object.entries(alert.data)
      .map(([k, v]) => `${k}=${typeof v === 'number' && /kobo$/i.test(k) ? naira(v) : String(v)}`)
      .join('; ')}`,
    `Company thresholds: floor ${naira(company.liquidityFloorKobo)}, large transfer ${naira(company.largeTransferThresholdKobo)}; estimated balance now ${naira(companyView.estimatedBalanceKobo)}.`,
    `Company period flows: inflows ${naira(companyView.flows.inflowsKobo)}, outflows ${naira(companyView.flows.outflowsKobo)}, net ${naira(companyView.flows.netKobo)}.`,
    '',
    'EVIDENCE TRANSACTIONS (ref | date | type | amount | description | counterparty | balance after)',
    ...txns.map((t) => txnLine(t, balances.has(t.id) ? ` | balance after ${naira(balances.get(t.id)!)}` : '')),
    '',
    `OTHER OPEN ALERTS FOR ${company.name}: ${companyView.alerts.filter((a) => a.status !== 'resolved' && a.id !== alert.id).length}`,
    ...companyView.alerts
      .filter((a) => a.status !== 'resolved' && a.id !== alert.id)
      .slice(0, 10)
      .map((a) => alertLine(a)),
  ];
  const extra = [company.liquidityFloorKobo, company.largeTransferThresholdKobo, companyView.estimatedBalanceKobo, companyView.flows.inflowsKobo, companyView.flows.outflowsKobo, companyView.flows.netKobo, ...[...balances.values()], ...Object.values(alert.data).filter((v): v is number => typeof v === 'number')];
  return finish(lines, txns, extra);
}

/** The whole visible portfolio: per-company positions, open alerts, the largest movements, concentration. */
export async function portfolioPack(summary: PortfolioSummary, companyTxns: Map<string, TransactionView[]>, counterparties: CounterpartySummary[]): Promise<ContextPack> {
  const txns: Transaction[] = [];
  const lines = [
    `PORTFOLIO: ${summary.companies.length} companies, ${summary.transactionCount} posted transactions, ${summary.openAlerts} open alerts.`,
    `Totals: estimated balance ${naira(summary.estimatedBalanceKobo)}; inflows ${naira(summary.flows.inflowsKobo)}; outflows ${naira(summary.flows.outflowsKobo)}; net ${naira(summary.flows.netKobo)}.`,
    '',
  ];
  for (const c of summary.companies) {
    lines.push(`COMPANY ${c.company.name}: estimated ${naira(c.estimatedBalanceKobo)} (${c.belowFloor ? 'BELOW' : 'above'} floor ${naira(c.company.liquidityFloorKobo)}), inflows ${naira(c.flows.inflowsKobo)}, outflows ${naira(c.flows.outflowsKobo)}, net ${naira(c.flows.netKobo)}, ${c.transactionCount} transactions, ${c.openAlerts} open alerts, ${c.mismatchCount} balance mismatches.`);
    const rows = (companyTxns.get(c.company.id) ?? []).map((v) => v.transaction);
    const largest = [...rows].sort((a, b) => b.amountKobo - a.amountKobo).slice(0, 8);
    for (const t of largest) {
      txns.push(t);
      lines.push(`  ${txnLine(t)}`);
    }
  }
  const companyNames = new Map(summary.companies.map((c) => [c.company.id, c.company.name]));
  lines.push('', 'OPEN ALERTS (each line names its company)', ...summary.alerts.slice(0, 40).map((a) => alertLine(a, companyNames.get(a.companyId) ?? a.companyId)), '', 'TOP COUNTERPARTIES BY OUTFLOW (name | share of outflows | amount | payments | companies)');
  for (const cp of counterparties.filter((x) => x.outflowsKobo > 0).slice(0, 10)) lines.push(`- ${cp.name} | ${Math.round(cp.outflowShare * 100)}% | ${naira(cp.outflowsKobo)} | ${cp.debits} | ${cp.companies.join(', ')}`);
  const extra = [summary.estimatedBalanceKobo, summary.flows.inflowsKobo, summary.flows.outflowsKobo, summary.flows.netKobo, ...summary.companies.flatMap((c) => [c.estimatedBalanceKobo, c.company.liquidityFloorKobo, c.flows.inflowsKobo, c.flows.outflowsKobo, c.flows.netKobo]), ...counterparties.slice(0, 10).map((cp) => cp.outflowsKobo)];
  return finish(lines, txns, extra);
}

/** Rows a natural-language question matched, with deterministic aggregates. */
export async function questionPack(question: string, rows: TransactionView[], aggregates: { count: number; inflowsKobo: number; outflowsKobo: number; netKobo: number; byCompany: { name: string; count: number; netKobo: number }[] }, planDescription: string): Promise<ContextPack> {
  // Only the rows the model is shown may back its citations; refs beyond the first 60 would let an invented reference pass the guard.
  const txns = rows.slice(0, 60).map((v) => v.transaction);
  const lines = [
    `QUESTION: ${question}`,
    `FILTER APPLIED BY CODE: ${planDescription}`,
    `RESULT: ${aggregates.count} transactions; inflows ${naira(aggregates.inflowsKobo)}; outflows ${naira(aggregates.outflowsKobo)}; net ${naira(aggregates.netKobo)}.`,
    ...aggregates.byCompany.map((c) => `  ${c.name}: ${c.count} transactions, net ${naira(c.netKobo)}`),
    '',
    `ROWS (first ${Math.min(rows.length, 60)}; ref | date | type | amount | description | counterparty | company | category)`,
    ...rows.slice(0, 60).map((v) => `${txnLine(v.transaction)} | ${v.companyName} | ${CATEGORY_LABEL[v.category]}`),
  ];
  return finish(lines, txns, [aggregates.inflowsKobo, aggregates.outflowsKobo, aggregates.netKobo, ...aggregates.byCompany.map((c) => c.netKobo)]);
}
