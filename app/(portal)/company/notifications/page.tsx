import type { Metadata } from 'next';
import { NotificationsView } from '@/components/portal/NotificationsView';
import { portal } from '@/lib/server/pages';

export const metadata: Metadata = { title: 'Notifications' };

export default async function Page({ searchParams }: PageProps<'/company/notifications'>) {
  const { session, paths, app } = await portal('company');
  const [notifications, sp] = await Promise.all([app.listNotifications(session), searchParams]);
  return <NotificationsView notifications={notifications} paths={paths} sp={sp} />;
}
