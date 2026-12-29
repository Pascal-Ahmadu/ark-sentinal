import type { Metadata } from 'next';
import { AskView } from '@/components/portal/AskView';
import { portal } from '@/lib/server/pages';
import { first } from '@/lib/utils/search-params';

export const metadata: Metadata = { title: 'Ask the register' };

export default async function Page({ searchParams }: PageProps<'/officer/ask'>) {
  const { session, paths, app, intelligence, store } = await portal('officer');
  const sp = await searchParams;
  const history = (await app.listInsights(session, { kind: 'question', limit: 50 })).filter((i) => i.createdBy === session.userId).slice(0, 15);
  const wanted = first(sp.insight);
  const current = (wanted ? history.find((i) => i.id === wanted) : null) ?? null;
  const user = await store.users.get(session.userId);
  return <AskView paths={paths} current={current} history={history} aiConfigured={intelligence.configured} greetingName={user?.name.split(' ')[0]} />;
}
