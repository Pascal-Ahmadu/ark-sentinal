import type { Metadata } from 'next';
import { CounterpartiesView } from '@/components/portal/CounterpartiesView';
import { portal } from '@/lib/server/pages';
import { periodFrom } from '@/lib/utils/search-params';

export const metadata: Metadata = { title: 'Counterparties' };

export default async function Page({ searchParams }: PageProps<'/manager/counterparties'>) {
  const { session, paths, app } = await portal('manager');
  const sp = await searchParams;
  const counterparties = await app.listCounterparties(session, periodFrom(sp));
  return <CounterpartiesView counterparties={counterparties} paths={paths} sp={sp} />;
}
