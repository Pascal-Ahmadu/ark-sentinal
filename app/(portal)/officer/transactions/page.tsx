import type { Metadata } from 'next';
import { TransactionsRegister } from '@/components/portal/TransactionsRegister';
import { loadRegister } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Transactions' };

export default async function Page({ searchParams }: PageProps<'/officer/transactions'>) {
  const d = await loadRegister('officer', searchParams);
  return <TransactionsRegister paths={d.paths} views={d.views} companies={d.companies} accounts={d.accounts} query={d.query} sp={d.sp} lockedCompany={d.lockedCompany} />;
}
