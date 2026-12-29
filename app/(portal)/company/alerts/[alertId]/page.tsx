import type { Metadata } from 'next';
import { AlertDetailView } from '@/components/portal/AlertDetailView';
import { loadAlert } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Alert' };

export default async function Page({ params }: PageProps<'/company/alerts/[alertId]'>) {
  const { alertId } = await params;
  const d = await loadAlert('company', alertId);
  return <AlertDetailView view={d.view} paths={d.paths} authors={d.authors} balances={d.balances} explanation={d.explanation} aiConfigured={d.aiConfigured} />;
}
