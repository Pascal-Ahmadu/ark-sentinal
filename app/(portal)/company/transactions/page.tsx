import type { Metadata } from 'next';
import { TransactionsRegister } from '@/components/portal/TransactionsRegister';
import { loadRegister } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Transactions' };

export default async function Page({ searchParams }: PageProps<'/company/transactions'>) {
  const d = await loadRegister('company', searchParams);
  return <TransactionsRegister paths={d.paths} views={d.views} companies={d.companies} accounts={d.accounts} query={d.query} sp={d.sp} lockedCompany={d.lockedCompany} />;
}
