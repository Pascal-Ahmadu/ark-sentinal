import { describe, expect, it } from 'vitest';
import { alertPack, companyPack, portfolioPack } from '@/lib/ai/context';
import { fallbackAlertExplanation, fallbackCompanySummary, fallbackPortfolioBriefing } from '@/lib/ai/fallback';
import { guardInsight, quotedAmounts } from '@/lib/ai/guard';
import { buildReportMarkdown } from '@/lib/ai/report';
import { forecastBalance } from '@/lib/domain/forecast';
import { createTestApp, OFFICER, readData } from '../support/fixtures';

async function loaded() {
  const { app, store } = await createTestApp();
  await app.importNotifications(OFFICER, { fileName: 'transaction_alerts_raw.csv', content: readData('transaction_alerts_raw.csv') });
  return { app, store };
}

describe('quotedAmounts', () => {
  it('reads plain, grouped and abbreviated naira amounts', () => {
    expect(quotedAmounts('a ₦3,400,000 debit and ₦1.2m later, then ₦750k')).toEqual([3_400_000, 1_200_000, 750_000]);
  });
});

describe('citation guard on a real context pack', () => {
  it('keeps grounded observations and drops invented references or amounts', async () => {
    const { app } = await loaded();
    const view = await app.getCompany(OFFICER, 'co-alpha');
    const txns = await app.listTransactions(OFFICER, { companyId: 'co-alpha' });
    const pack = await companyPack(view, txns, forecastBalance(view.series, view.company.liquidityFloorKobo));
    expect(pack.refs.size).toBe(91);
    expect(pack.text).toContain('TXN002');
    expect(pack.text).not.toContain('Dear Customer');

    const result = guardInsight(
      {
        headline: 'Alpha is tight on liquidity',
        observations: [
          { kind: 'anomaly', severity: 'high', claim: 'TXN002 moved ₦8,500,000 out in one transfer.', transaction_refs: ['TXN002'], confidence: 0.9 },
          { kind: 'anomaly', severity: 'high', claim: 'A ₦9,999,999 transfer looks odd.', transaction_refs: ['TXN002'], confidence: 0.9 },
          { kind: 'risk', severity: 'medium', claim: 'Reference TXN999 is suspicious.', transaction_refs: ['TXN999'], confidence: 0.8 },
          { kind: 'trend', severity: null, claim: 'Inflows are slowing.', transaction_refs: [], confidence: 0.7 },
          { kind: 'recommendation', severity: null, claim: 'Call the finance contact about the large transfers.', transaction_refs: [], confidence: 0.9 },
          { kind: 'summary', severity: null, claim: 'Estimated balance is about ₦2.66m against a ₦2,000,000 floor.', transaction_refs: [], confidence: 0.95 },
        ],
      },
      pack,
    );
    expect(result.content.observations.map((o) => o.kind)).toEqual(['anomaly', 'recommendation', 'summary']);
    expect(result.dropped.map((d) => d.reason)).toEqual([expect.stringContaining('₦9,999,999'), expect.stringContaining('TXN999'), 'no supporting transaction cited']);
    expect(result.content.needsHumanReview).toBe(true);
  });

  it('passes a fully grounded insight without review', async () => {
    const { app } = await loaded();
    const view = await app.getCompany(OFFICER, 'co-horizon');
    const txns = await app.listTransactions(OFFICER, { companyId: 'co-horizon' });
    const pack = await companyPack(view, txns, null);
    const result = guardInsight(fallbackCompanySummary(view, txns, null), pack);
    expect(result.dropped).toEqual([]);
    expect(result.content.needsHumanReview).toBe(false);
    expect(result.content.observations.length).toBeGreaterThanOrEqual(4);
  });
});

describe('fallback narratives are grounded by construction', () => {
  it('alert explanation cites the evidence rows', async () => {
    const { app, store } = await loaded();
    const [alert] = await app.listAlerts(OFFICER, { rule: 'large_outgoing_transfer' });
    const view = await app.getAlert(OFFICER, alert.id);
    const companyView = await app.getCompany(OFFICER, view.company.id);
    const balances = new Map<string, number>();
    for (const t of await store.transactions.where({ accountId: view.transactions[0].transaction.accountId })) balances.set(t.id, 0);
    const pack = await alertPack(view, balances, companyView);
    const result = guardInsight(fallbackAlertExplanation(view, balances), pack);
    expect(result.dropped).toEqual([]);
    expect(result.content.observations[0].transactionRefs).toContain(view.transactions[0].transaction.reference);
  });

  it('portfolio briefing and report build from the same figures', async () => {
    const { app, store } = await loaded();
    const summary = await app.portfolio(OFFICER);
    const counterparties = await app.listCounterparties(OFFICER);
    const txns = new Map([['co-alpha', await app.listTransactions(OFFICER, { companyId: 'co-alpha' })], ['co-horizon', await app.listTransactions(OFFICER, { companyId: 'co-horizon' })]]);
    const pack = await portfolioPack(summary, txns, counterparties);
    const result = guardInsight(fallbackPortfolioBriefing(summary), pack);
    expect(result.dropped).toEqual([]);
    const md = buildReportMarkdown({
      title: 'Weekly portfolio report',
      generatedAt: '29 Dec 2026, 12:00',
      period: {},
      summary,
      alerts: await app.listAlerts(OFFICER),
      companyNames: new Map((await store.companies.all()).map((c) => [c.id, c.name])),
      counterparties,
      briefing: { content: result.content, model: 'rules-based', fallback: true },
    });
    expect(md).toContain('| Alpha Commodities | ₦2,655,000 |');
    expect(md).toContain('| Horizon Trading | ₦14,880,000 |');
    expect(md).toContain('## Open risk alerts');
    expect(md).toContain('Rule-based briefing');
  });
});
