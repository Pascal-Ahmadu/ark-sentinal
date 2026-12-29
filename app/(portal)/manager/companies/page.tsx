import type { Metadata } from 'next';
import { CompaniesTable } from '@/components/portal/CompaniesTable';
import { loadDashboard } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Companies' };

export default async function Page({ searchParams }: PageProps<'/manager/companies'>) {
  const sp = await searchParams;
  const d = await loadDashboard('manager', searchParams);
  return <CompaniesTable companies={d.summary.companies} paths={d.paths} sp={sp} />;
}
