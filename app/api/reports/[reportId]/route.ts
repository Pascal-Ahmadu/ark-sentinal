import { NextResponse, type NextRequest } from 'next/server';
import { renderMarkdown } from '@/components/portal/ReportsView';
import { NotFoundError } from '@/lib/app/contract';
import { getServices } from '@/lib/server/context';
import { getSession } from '@/lib/server/session';

/** Downloads a stored report as Markdown, or serves a printable HTML page (browser print → PDF). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ reportId: string }> }) {
  const session = await getSession();
  if (!session) return new NextResponse('Sign in to download reports.', { status: 401 });
  const { reportId } = await params;
  const { app } = await getServices();
  let report;
  try {
    report = await app.getReport(session, reportId);
  } catch (e) {
    if (e instanceof NotFoundError) return new NextResponse('Not found', { status: 404 });
    throw e;
  }
  const safeName = report.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'report';
  if (request.nextUrl.searchParams.get('format') === 'html') {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(report.title)}</title><style>
      body{font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:#292929;max-width:900px;margin:40px auto;padding:0 24px;line-height:1.5}
      h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 8px;border-bottom:1px solid #DCDCDC;padding-bottom:4px}h3{font-size:15px;margin:16px 0 6px}
      table{border-collapse:collapse;width:100%;margin:8px 0;font-size:13px}th,td{border-bottom:1px solid #DCDCDC;padding:6px 8px;text-align:left}th{background:#F6F6F6;font-weight:500}
      ul{padding-left:20px}blockquote{border-left:4px solid #C9A227;margin:12px 0;padding-left:12px;color:#7C7C7C}
      .print{position:fixed;top:12px;right:12px;padding:8px 14px;border:1px solid #DCDCDC;border-radius:4px;background:#fff;cursor:pointer}@media print{.print{display:none}}
    </style></head><body><button class="print" onclick="window.print()">Print / save as PDF</button>${renderMarkdown(report.markdown)}</body></html>`;
    return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
  return new NextResponse(report.markdown, {
    headers: { 'content-type': 'text/markdown; charset=utf-8', 'content-disposition': `attachment; filename="${safeName}.md"`, 'cache-control': 'no-store' },
  });
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
