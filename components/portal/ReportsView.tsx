import Link from 'next/link';
import { DocumentTextIcon } from '@heroicons/react/24/outline';
import type { MonitoringReport } from '@/lib/domain/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate, formatDateTime } from '@/lib/utils/format';
import { first, pageNumber, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { ListTableCard, TableSecondaryButton, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';
import { ReportModal } from './ReportModal';
import { applySort } from './sort';

const PAGE_SIZE = 10;

export function ReportsView({ reports, paths, users, sp, aiConfigured }: { reports: MonitoringReport[]; paths: PortalPaths; users: Map<string, string>; sp: Search; aiConfigured: boolean }) {
  const base = `${paths.home}/reports`;
  const href = (page: number) => `${base}${queryString({ page: page > 1 ? page : undefined, sort: first(sp.sort), dir: first(sp.dir) })}`;
  const sorted = applySort(
    reports.map((r) => ({ r, sortValues: { title: r.title, created: r.createdAt, by: users.get(r.createdBy) ?? r.createdBy, period: r.periodFrom ?? '' } })),
    sp,
  ).map((x) => x.r);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const columns: ListColumn[] = [
    { key: 'title', header: 'Report' },
    { key: 'period', header: 'Period', hideBelow: 'xl' },
    { key: 'created', header: 'Generated' },
    { key: 'by', header: 'By', hideBelow: 'lg' },
    { key: 'model', header: 'Briefing', sortable: false },
  ];
  const rows: ListRow[] = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => ({
    id: r.id,
    name: r.title,
    href: `${base}/${r.id}`,
    cells: [
      <TextWithSupport key="t" text={r.title} href={`${base}/${r.id}`} support="Markdown · printable" />,
      <span key="p">{r.periodFrom || r.periodTo ? `${r.periodFrom ? formatDate(r.periodFrom) : '…'} to ${r.periodTo ? formatDate(r.periodTo) : '…'}` : 'All activity'}</span>,
      <span key="c" className="whitespace-nowrap">
        {formatDateTime(r.createdAt)}
      </span>,
      <span key="b">{users.get(r.createdBy) ?? r.createdBy}</span>,
      <Badge key="m" tone={r.model ? (r.model.startsWith('rules') ? 'neutral' : 'brand') : 'neutral'}>
        {r.model ?? 'Figures only'}
      </Badge>,
    ],
  }));
  return (
    <>
      <PageHeader home={{ href: paths.home, label: paths.homeLabel }} crumbs={[{ label: 'Reports' }]} title="Monitoring reports" description="Portfolio reports generated from the ledger: positions, flows, open alerts, counterparty concentration and, when requested, the AI briefing with its citations. Download as Markdown or print to PDF." />
      <Container>
        <ListTableCard
          title="Reports"
          columns={columns}
          rows={rows}
          actions={paths.role === 'officer' ? <ReportModal aiConfigured={aiConfigured} /> : undefined}
          empty={<EmptyState icon={DocumentTextIcon} title="No reports yet" description={paths.role === 'officer' ? 'Generate the first portfolio monitoring report.' : 'A monitoring officer has not generated a report yet.'} />}
          page={page}
          pageCount={pageCount}
          total={reports.length}
          totalLabel="report"
          hrefForPage={href}
        />
      </Container>
    </>
  );
}

/** One report rendered from its Markdown, with download and print. */
export function ReportView({ report, paths, author }: { report: MonitoringReport; paths: PortalPaths; author: string }) {
  const base = `${paths.home}/reports`;
  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Reports', href: base }, { label: report.title }]}
        title={report.title}
        description={`Generated ${formatDateTime(report.createdAt)} by ${author}${report.model ? ` · briefing: ${report.model}` : ''}`}
        actions={
          <>
            <TableSecondaryButton href={`/api/reports/${report.id}?format=md`} download>
              Download Markdown
            </TableSecondaryButton>
            <Link href={`/api/reports/${report.id}?format=html`} target="_blank" className="inline-flex h-9 items-center justify-center gap-2 rounded bg-brand-600 px-3 text-sm font-bold text-[#FDFDFD] hover:bg-brand-700">
              Print / save as PDF
            </Link>
          </>
        }
      />
      <Container>
        <Card>
          <CardHeader title="Report" description="Rendered from the stored Markdown; the figures are those at generation time." />
          <CardBody>
            <article className="prose-sm max-w-none text-[#292929] [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:font-semibold [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border-b [&_td]:border-[#DCDCDC] [&_td]:px-2 [&_td]:py-1.5 [&_th]:border-b [&_th]:border-[#DCDCDC] [&_th]:bg-[#F6F6F6] [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-normal [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_blockquote]:border-l-4 [&_blockquote]:border-[#C9A227] [&_blockquote]:pl-3 [&_blockquote]:text-[#7C7C7C] [&_p]:my-2" dangerouslySetInnerHTML={{ __html: renderMarkdown(report.markdown) }} />
          </CardBody>
        </Card>
      </Container>
    </>
  );
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s: string) => escape(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/_(.+?)_/g, '<em>$1</em>');

/** A small Markdown renderer for the report's own output (headings, tables, lists, quotes, paragraphs). Input is escaped first. */
export function renderMarkdown(md: string): string {
  const out: string[] = [];
  const lines = md.split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\|/.test(line)) {
      const rows: string[] = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r: string) => r.replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
      const header = cells(rows[0]);
      const body = rows.slice(2);
      out.push(`<table><thead><tr>${header.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^- /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^- /.test(lines[i])) items.push(`<li>${inline(lines[i++].slice(2))}</li>`);
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    const h = line.match(/^(#{1,3}) (.*)$/);
    if (h) {
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    } else if (/^> /.test(line)) {
      out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    } else if (line.trim()) {
      out.push(`<p>${inline(line)}</p>`);
    }
    i++;
  }
  return out.join('\n');
}
