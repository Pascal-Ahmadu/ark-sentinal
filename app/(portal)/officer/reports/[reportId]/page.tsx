import type { Metadata } from 'next';
import { ReportView } from '@/components/portal/ReportsView';
import { orNotFound, portal, userNames } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Report' };

export default async function Page({ params }: PageProps<'/officer/reports/[reportId]'>) {
  const { reportId } = await params;
  const { session, paths, app, store } = await portal('officer');
  const [report, users] = await Promise.all([orNotFound(app.getReport(session, reportId)), userNames(store)]);
  return <ReportView report={report} paths={paths} author={users.get(report.createdBy) ?? report.createdBy} />;
}
