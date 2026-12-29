import type { Metadata } from 'next';
import { ImportReportView } from '@/components/portal/ImportReportView';
import { orNotFound, portal, userNames } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Import report' };

export default async function Page({ params, searchParams }: PageProps<'/officer/imports/[runId]'>) {
  const [{ runId }, sp] = await Promise.all([params, searchParams]);
  const { session, paths, app, store } = await portal('officer');
  const [report, users] = await Promise.all([orNotFound(app.getImportRun(session, runId)), userNames(store)]);
  return <ImportReportView report={report} paths={paths} actorName={users.get(report.run.actorUserId) ?? report.run.actorUserId} sp={sp} />;
}
