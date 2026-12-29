import type { Metadata } from 'next';
import { AuditView, readAuditQuery } from '@/components/portal/AuditView';
import { portal, userNames } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Audit log' };

export default async function Page({ searchParams }: PageProps<'/officer/audit'>) {
  const { session, paths, app, store } = await portal('officer');
  const sp = await searchParams;
  const query = readAuditQuery(sp);
  const [entries, users] = await Promise.all([app.listAuditLog(session, { action: query.action || undefined, actorUserId: query.actorUserId || undefined, q: query.q || undefined, from: query.from, to: query.to, limit: 1000 }), userNames(store)]);
  return <AuditView entries={entries} paths={paths} users={users} sp={sp} query={query} />;
}
