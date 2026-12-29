import { NextResponse, type NextRequest } from 'next/server';
import { readRegisterQuery } from '@/components/portal/TransactionsRegister';
import { getServices } from '@/lib/server/context';
import { getSession } from '@/lib/server/session';
import { CATEGORY_LABEL } from '@/lib/domain/categorise';
import { formatDateTime } from '@/lib/utils/format';
import { searchFromUrl } from '@/lib/utils/search-params';

const csvCell = (v: string | number | null) => {
  const s = v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * The register's "Export" button: the current filtered view as CSV. Scoped
 * exactly like the page (a company user only ever exports its own rows), so
 * it reuses the same query reader and the same application call.
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return new NextResponse('Sign in to export.', { status: 401 });
  const query = readRegisterQuery(searchFromUrl(request.nextUrl));
  const companyId = session.role === 'company' && session.partyId ? session.partyId : query.companyId || undefined;
  const { app } = await getServices();
  const views = await app.listTransactions(session, { companyId, accountId: query.accountId || undefined, direction: query.direction || undefined, category: query.category || undefined, from: query.from, to: query.to, q: query.q || undefined });

  const header = ['Date and time (WAT)', 'Company', 'Bank and account', 'Reference', 'Type', 'Amount (NGN)', 'Description', 'Counterparty', 'Category', 'Reported balance (NGN)', 'Source email subject'];
  const lines = [header.map(csvCell).join(',')];
  for (const v of views) {
    const t = v.transaction;
    lines.push(
      [formatDateTime(t.occurredAt), v.companyName, v.accountLabel, t.reference, t.direction, (t.amountKobo / 100).toFixed(2), t.description, t.counterparty, CATEGORY_LABEL[v.category], t.reportedBalanceKobo === null ? null : (t.reportedBalanceKobo / 100).toFixed(2), v.emailSubject]
        .map(csvCell)
        .join(','),
    );
  }
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(`﻿${lines.join('\r\n')}\r\n`, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="ark-sentinel-transactions-${stamp}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
