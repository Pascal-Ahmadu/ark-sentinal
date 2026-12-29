import type { Metadata } from 'next';
import { AlertsListPage } from '@/components/portal/AlertsListPage';
import { loadAlerts } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Alerts' };

export default async function Page({ searchParams }: PageProps<'/company/alerts'>) {
  const d = await loadAlerts('company', searchParams);
  return <AlertsListPage alerts={d.alerts} companies={d.companies} paths={d.paths} sp={d.sp} />;
}
