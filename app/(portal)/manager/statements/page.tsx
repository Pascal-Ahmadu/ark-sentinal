import type { Metadata } from 'next';
import { StatementsView } from '@/components/portal/StatementsView';
import { loadStatements } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Statements' };

export default async function Page({ searchParams }: PageProps<'/manager/statements'>) {
  const d = await loadStatements('manager', searchParams);
  // No accounts prop: managers read statements but cannot upload one.
  return <StatementsView items={d.items} paths={d.paths} users={d.users} sp={d.sp} filterLabel={d.filterLabel} />;
}
