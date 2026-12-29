import type { Metadata } from 'next';
import { StatementDetailView } from '@/components/portal/StatementDetailView';
import { loadStatement } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Statement' };

export default async function Page({ params, searchParams }: PageProps<'/officer/statements/[statementId]'>) {
  const [{ statementId }, sp] = await Promise.all([params, searchParams]);
  const d = await loadStatement('officer', statementId);
  return <StatementDetailView view={d.view} paths={d.paths} sp={sp} uploadedByName={d.users.get(d.view.statement.uploadedBy) ?? d.view.statement.uploadedBy} />;
}
