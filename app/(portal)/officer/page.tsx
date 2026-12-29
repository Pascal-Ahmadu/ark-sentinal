import type { Metadata } from 'next';
import { PortfolioDashboard } from '@/components/portal/PortfolioDashboard';
import { loadDashboard } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function Page({ searchParams }: PageProps<'/officer'>) {
  const d = await loadDashboard('officer', searchParams);
  const firstName = (d.user?.name ?? '').split(/\s+/)[0];
  return <PortfolioDashboard summary={d.summary} period={d.period} paths={d.paths} greeting={`Welcome back, ${firstName}`} companiesById={d.companiesById} briefing={d.briefing} aiConfigured={d.aiConfigured} />;
}
