import type { Metadata } from 'next';
import { CompanyProfile } from '@/components/portal/CompanyProfile';
import { loadCompany } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Company' };

export default async function Page({ params, searchParams }: PageProps<'/officer/companies/[companyId]'>) {
  const { companyId } = await params;
  const d = await loadCompany('officer', companyId, searchParams);
  return <CompanyProfile view={d.view} period={d.period} paths={d.paths} forecast={d.forecast} insight={d.insight} aiConfigured={d.aiConfigured} />;
}
