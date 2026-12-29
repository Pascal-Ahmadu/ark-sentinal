import type { Metadata } from 'next';
import { CompaniesTable } from '@/components/portal/CompaniesTable';
import { loadDashboard } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Companies' };

export default async function Page({ searchParams }: PageProps<'/officer/companies'>) {
  const sp = await searchParams;
  const d = await loadDashboard('officer', searchParams);
  return <CompaniesTable companies={d.summary.companies} paths={d.paths} sp={sp} />;
}
