import type { Metadata } from 'next';
import { ImportsView } from '@/components/portal/ImportsView';
import { portal, userNames } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Imports' };

export default async function Page({ searchParams }: PageProps<'/officer/imports'>) {
  const { session, paths, app, store } = await portal('officer');
  const [runs, users, sp] = await Promise.all([app.listImportRuns(session), userNames(store), searchParams]);
  return <ImportsView runs={runs} paths={paths} users={users} sp={sp} />;
}
