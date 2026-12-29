import type { Metadata } from 'next';
import { LoansView } from '@/components/portal/LoansView';
import { loadLoans } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Loan repayments' };

export default async function Page({ searchParams }: PageProps<'/manager/loans'>) {
  const d = await loadLoans('manager', searchParams);
  return <LoansView items={d.items} paths={d.paths} sp={d.sp} />;
}
