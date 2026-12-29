import type { Metadata } from 'next';
import { ReportsView } from '@/components/portal/ReportsView';
import { portal, userNames } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Reports' };

export default async function Page({ searchParams }: PageProps<'/officer/reports'>) {
  const { session, paths, app, store, intelligence } = await portal('officer');
  const [reports, users, sp] = await Promise.all([app.listReports(session), userNames(store), searchParams]);
  return <ReportsView reports={reports} paths={paths} users={users} sp={sp} aiConfigured={intelligence.configured} />;
}
