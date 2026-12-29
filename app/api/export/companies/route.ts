import { NextResponse, type NextRequest } from 'next/server';
import { getServices } from '@/lib/server/context';
import { getSession } from '@/lib/server/session';
import { formatDateTime } from '@/lib/utils/format';
import { periodFrom, searchFromUrl } from '@/lib/utils/search-params';

const csvCell = (v: string | number | null) => {
  const s = v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const naira = (kobo: number) => (kobo / 100).toFixed(2);

/**
 * High-level export: one row per company the viewer can see, with its
 * configured thresholds, liquidity position, flows for the requested period
 * and alert counts. Scoped exactly like the pages.
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return new NextResponse('Sign in to export.', { status: 401 });
  const period = periodFrom(searchFromUrl(request.nextUrl));
  const { app } = await getServices();
  const [companies, alerts] = await Promise.all([app.listCompanies(session, period), app.listAlerts(session)]);

  const header = [
    'Company',
    'Sector',
    'Estimated balance (NGN)',
    'Liquidity floor (NGN)',
    'Below liquidity floor',
    'Large-transfer threshold (NGN)',
    'Total inflows (NGN)',
    'Total outflows (NGN)',
    'Net cash flow (NGN)',
    'Credits',
    'Debits',
    'Transactions',
    'Reported-balance mismatches',
    'Open alerts',
    'Resolved alerts',
    'Last activity (WAT)',
    'Period from',
    'Period to',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const c of companies) {
    const mine = alerts.filter((a) => a.companyId === c.company.id);
    lines.push(
      [
        c.company.name,
        c.company.sector,
        naira(c.estimatedBalanceKobo),
        naira(c.company.liquidityFloorKobo),
        c.belowFloor ? 'yes' : 'no',
        naira(c.company.largeTransferThresholdKobo),
        naira(c.flows.inflowsKobo),
        naira(c.flows.outflowsKobo),
        naira(c.flows.netKobo),
        c.flows.credits,
        c.flows.debits,
        c.transactionCount,
        c.mismatchCount,
        mine.filter((a) => a.status !== 'resolved').length,
        mine.filter((a) => a.status === 'resolved').length,
        c.lastTransactionAt ? formatDateTime(c.lastTransactionAt) : null,
        period.from ?? 'all',
        period.to ?? 'all',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(`﻿${lines.join('\r\n')}\r\n`, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="ark-sentinel-portfolio-summary-${stamp}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
