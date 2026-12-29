import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CompanyProfile } from '@/components/portal/CompanyProfile';
import { loadCompany, portal } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Overview' };

export default async function Page({ searchParams }: PageProps<'/company'>) {
  const { session } = await portal('company');
  if (!session.partyId) notFound();
  const d = await loadCompany('company', session.partyId, searchParams);
  return <CompanyProfile view={d.view} period={d.period} paths={d.paths} forecast={d.forecast} insight={d.insight} aiConfigured={d.aiConfigured} />;
}
