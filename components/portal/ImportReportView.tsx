import Link from 'next/link';
import { BellAlertIcon, CheckCircleIcon, DocumentDuplicateIcon, EnvelopeIcon, ExclamationTriangleIcon, InboxIcon } from '@heroicons/react/24/outline';
import type { ExceptionView, ImportReport } from '@/lib/app/contract';
import { accountLabel } from '@/lib/app/monitoring-app';
import { Badge, toneFor } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { KpiCard } from '@/components/ui/kpi-card';
import { Tabs } from '@/components/ui/tabs';
import { formatDate, formatDateTime, formatDuration, REASON_LABEL, titleCase } from '@/lib/utils/format';
import { formatNaira } from '@/lib/utils/money';
import { first, pageNumber, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { ExceptionActions } from './ExceptionActions';
import { PageHeader } from './PageHeader';
import { FilterChips, SearchBox } from './SearchBox';
import { applySort } from './sort';
import { TRANSACTION_COLUMNS, transactionRow } from './TransactionsTable';

const PAGE_SIZE = 15;
type Tab = 'set_aside' | 'duplicates' | 'posted';
const TABS: { key: Tab; label: string }[] = [
  { key: 'set_aside', label: 'Set aside' },
  { key: 'duplicates', label: 'Duplicates' },
  { key: 'posted', label: 'Posted' },
];

/**
 * The coverage report for one import: five KPI cards, one line of what each
 * account received, and a single tabbed table. It opens on "Set aside", the
 * only rows that need a human; duplicates and posted rows are a tab away.
 */
export function ImportReportView({ report, paths, actorName, sp }: { report: ImportReport; paths: PortalPaths; actorName: string; sp: Search }) {
  const { run } = report;
  const self = paths.importRun(run.id);
  const rawTab = first(sp.tab);
  const tab: Tab = TABS.some((t) => t.key === rawTab) ? (rawTab as Tab) : 'set_aside';
  const q = first(sp.q).trim();
  const needle = q.toLowerCase();
  const href = (next: { tab?: Tab; q?: string; page?: number }) => {
    const full = { tab, q, page: 1, ...next };
    return `${self}${queryString({ tab: full.tab === 'set_aside' ? undefined : full.tab, q: full.q, page: full.page > 1 ? full.page : undefined, sort: first(sp.sort), dir: first(sp.dir) })}`;
  };

  const setAside = report.exceptions.filter((e) => e.exception.reason !== 'duplicate');
  const duplicates = report.exceptions.filter((e) => e.exception.reason === 'duplicate');
  const openCount = setAside.filter((e) => e.exception.status === 'open').length;
  const postedLater = setAside.filter((e) => e.exception.status === 'posted').length;
  const counts: Record<Tab, number> = { set_aside: setAside.length, duplicates: duplicates.length, posted: report.posted.length };

  const exceptionMatches = (e: ExceptionView) => !needle || `${e.email?.subject ?? ''} ${e.exception.reference ?? ''} ${e.exception.message} ${REASON_LABEL[e.exception.reason]} ${e.companyName ?? ''}`.toLowerCase().includes(needle);
  const exceptionRow = (e: ExceptionView): ListRow => {
    const x = e.exception;
    const account = x.bank && x.accountSuffix ? accountLabel({ bank: x.bank, accountSuffix: x.accountSuffix }) : '—';
    return {
      id: x.id,
      name: `${REASON_LABEL[x.reason]} ${x.reference ?? ''}`,
      href: x.duplicateOfTransactionId ? paths.transaction(x.duplicateOfTransactionId) : self,
      sortValues: { reason: REASON_LABEL[x.reason], email: e.email?.subject ?? '', received: e.email?.receivedAt ?? '', account, reference: x.reference ?? '', status: x.status },
      cells: [
        <Badge key="r" tone={toneFor.reason[x.reason]}>
          {REASON_LABEL[x.reason]}
        </Badge>,
        <TextWithSupport key="e" text={e.email?.subject ?? x.emailId} support={e.email ? `${e.email.fromAddress} · ${formatDateTime(e.email.receivedAt)}` : undefined} />,
        <TextWithSupport key="a" text={account} support={e.companyName ?? (x.reason === 'unknown_account' ? 'Not in registry' : undefined)} />,
        <span key="ref" className="font-mono text-sm text-[#292929]">
          {x.reference ?? '—'}
        </span>,
        x.reason === 'duplicate' && x.duplicateOfTransactionId ? (
          <Link key="w" href={paths.transaction(x.duplicateOfTransactionId)} className="text-sm text-brand-700 hover:underline">
            Original: {x.reference}
          </Link>
        ) : (
          <span key="w" className="block max-w-[360px] text-sm text-[#525252]">
            {x.message}
          </span>
        ),
        ...(x.reason === 'duplicate'
          ? []
          : [
              x.status === 'open' ? (
                <ExceptionActions key="s" exception={x} emailText={e.email?.bodyText ?? ''} />
              ) : x.status === 'posted' && x.postedTransactionId ? (
                <TextWithSupport key="s" text={<Badge tone="success">Posted</Badge>} support={<Link href={paths.transaction(x.postedTransactionId)} className="text-brand-700 hover:underline">Open the transaction</Link>} />
              ) : (
                <TextWithSupport key="s" text={<Badge tone="neutral">Dismissed</Badge>} support={x.resolutionNote ?? undefined} />
              ),
            ]),
      ],
    };
  };
  const exceptionColumns: ListColumn[] = [
    { key: 'reason', header: 'Reason' },
    { key: 'email', header: 'Email' },
    { key: 'account', header: 'Account', hideBelow: 'xl' },
    { key: 'reference', header: 'Reference', hideBelow: 'lg' },
    { key: 'why', header: tab === 'duplicates' ? 'Already posted as' : 'Why it was not posted', sortable: false, className: 'min-w-[280px]' },
    ...(tab === 'duplicates' ? [] : [{ key: 'status', header: 'Status', sortable: false, className: 'w-[200px]' }]),
  ];

  let columns: ListColumn[];
  let allRows: ListRow[];
  if (tab === 'posted') {
    columns = TRANSACTION_COLUMNS;
    allRows = report.posted.filter((v) => !needle || `${v.transaction.reference} ${v.transaction.description} ${v.transaction.counterparty ?? ''} ${v.companyName}`.toLowerCase().includes(needle)).map((v) => transactionRow(v, paths.transaction));
  } else {
    columns = exceptionColumns;
    allRows = (tab === 'duplicates' ? duplicates : setAside).filter(exceptionMatches).map(exceptionRow);
  }
  const sorted = applySort(allRows, sp);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const rows = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const byAccount = report.postedByAccount.map((p) => `${p.companyName} +${p.posted} (${formatNaira(p.inflowsKobo - p.outflowsKobo)} net)`).join(' · ');

  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Imports', href: paths.imports }, { label: run.fileName }]}
        title={
          <span className="flex flex-wrap items-center gap-3">
            Import report <Badge tone={toneFor.importStatus[run.status]}>{titleCase(run.status)}</Badge>
          </span>
        }
        description={`${run.fileName} (${run.format.toUpperCase()}) · imported by ${actorName} · ${formatDateTime(run.startedAt)} · ${formatDuration(run.startedAt, run.finishedAt)}`}
      />
      <Container>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard icon={EnvelopeIcon} label="Emails read" value={String(run.emailsRead)} change={null} href={paths.imports} hrefLabel="All imports" />
          <KpiCard icon={CheckCircleIcon} label="Posted" value={String(run.posted)} change={null} href={href({ tab: 'posted' })} hrefLabel="See the posted transactions" />
          <KpiCard icon={DocumentDuplicateIcon} label="Duplicates skipped" value={String(run.duplicates)} change={null} href={href({ tab: 'duplicates' })} hrefLabel="See the duplicates" />
          <KpiCard icon={ExclamationTriangleIcon} label="Set aside" value={String(run.setAside)} change={null} tag={openCount > 0 ? `${openCount} to review` : undefined} href={href({ tab: 'set_aside' })} hrefLabel="See what was set aside" />
          <KpiCard icon={BellAlertIcon} label="Alerts raised" value={String(report.alertsRaised)} change={null} href={`${paths.alerts}${queryString({ tab: 'open' })}`} hrefLabel="Open alerts" />
        </div>
        <p className="mt-3 text-sm text-[#525252]">
          {run.posted} + {run.duplicates} + {run.setAside} = {run.posted + run.duplicates + run.setAside} of {run.emailsRead} emails accounted for.
          {byAccount ? ` Posted: ${byAccount}.` : ' Nothing new was posted by this import.'}
          {postedLater > 0 ? ` ${postedLater} set-aside email${postedLater === 1 ? ' was' : 's were'} later corrected and posted by an officer.` : ''}
          {setAside.length > 0 ? (openCount > 0 ? ` ${openCount} set-aside email${openCount === 1 ? '' : 's'} still need${openCount === 1 ? 's' : ''} a decision: post it with corrected details or dismiss it with a reason.` : ' Every set-aside email has been resolved.') : ''}
        </p>
        {run.error ? <p className="mt-3 rounded-lg border border-[#FF5E5E] bg-[#FFF0F0] px-4 py-3 text-sm text-[#FF5E5E]">The import stopped early: {run.error}. Records posted before the failure are kept; re-upload the file to continue (already posted references are skipped).</p> : null}
      </Container>
      <Container>
        <div className="flex flex-col gap-6">
          <Tabs label="Import outcome" items={TABS.map((t) => ({ href: href({ tab: t.key }), label: t.label, active: tab === t.key, count: counts[t.key] }))} />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SearchBox action={self} value={q} placeholder={tab === 'posted' ? 'Search reference, description or counterparty' : 'Search subject, reference or reason'} hidden={{ ...(tab !== 'set_aside' ? { tab } : {}) }} />
            <FilterChips chips={q ? [{ label: `“${q}”`, href: href({ q: '' }) }] : []} />
          </div>
          <ListTableCard
            title={TABS.find((t) => t.key === tab)!.label}
            columns={columns}
            rows={rows}
            empty={<EmptyState icon={InboxIcon} title={q ? 'Nothing matches' : tab === 'set_aside' ? 'Nothing was set aside' : tab === 'duplicates' ? 'No duplicates' : 'Nothing posted'} description={q ? 'Clear the search to see every row.' : tab === 'set_aside' ? 'Every email was posted or recognised as a duplicate.' : undefined} />}
            page={page}
            pageCount={pageCount}
            total={sorted.length}
            totalLabel={tab === 'posted' ? 'transaction' : 'email'}
            hrefForPage={(p) => href({ page: p })}
            rowMenu={tab === 'posted' || tab === 'duplicates'}
          />
        </div>
      </Container>
      <Container>
        <p className="text-sm text-[#7C7C7C]">
          Import started {formatDate(run.startedAt)}. Next: review the{' '}
          <Link href={`${paths.alerts}${queryString({ tab: 'open' })}`} className="font-semibold text-brand-700 hover:underline">
            open alerts
          </Link>{' '}
          or go back to the{' '}
          <Link href={paths.home} className="font-semibold text-brand-700 hover:underline">
            dashboard
          </Link>
          .
        </p>
      </Container>
    </>
  );
}
