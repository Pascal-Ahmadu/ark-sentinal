import type { Metadata } from 'next';
import { PortfolioDashboard } from '@/components/portal/PortfolioDashboard';
import { loadDashboard } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Portfolio' };

export default async function Page({ searchParams }: PageProps<'/manager'>) {
  const d = await loadDashboard('manager', searchParams);
  return <PortfolioDashboard summary={d.summary} period={d.period} paths={d.paths} greeting={`Portfolio overview`} companiesById={d.companiesById} briefing={d.briefing} aiConfigured={d.aiConfigured} />;
}
