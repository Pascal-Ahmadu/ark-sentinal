import type { Metadata } from 'next';
import { StatementsView } from '@/components/portal/StatementsView';
import { loadStatements } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Statements' };

export default async function Page({ searchParams }: PageProps<'/officer/statements'>) {
  const d = await loadStatements('officer', searchParams);
  return <StatementsView items={d.items} paths={d.paths} users={d.users} sp={d.sp} accounts={d.accounts} filterLabel={d.filterLabel} />;
}
