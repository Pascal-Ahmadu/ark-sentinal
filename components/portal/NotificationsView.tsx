import Link from 'next/link';
import { BellIcon } from '@heroicons/react/24/outline';
import { markNotificationsReadAction } from '@/app/(portal)/officer/intelligence-actions';
import type { Notification } from '@/lib/domain/types';
import { Badge } from '@/components/ui/badge';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDateTime } from '@/lib/utils/format';
import { first, pageNumber, queryString, type Search } from '@/lib/utils/search-params';
import type { PortalPaths } from '@/lib/server/portal';
import { ListTableCard, TextWithSupport, type ListColumn, type ListRow } from './ListTableCard';
import { PageHeader } from './PageHeader';

const PAGE_SIZE = 20;
const KIND_LABEL: Record<Notification['kind'], string> = { alert_raised: 'Alert', import_completed: 'Import', report_ready: 'Report' };
const KIND_TONE: Record<Notification['kind'], 'error' | 'info' | 'brand'> = { alert_raised: 'error', import_completed: 'info', report_ready: 'brand' };

/** The viewer's in-app notifications: alerts raised on companies they can see, imports and reports. */
export function NotificationsView({ notifications, paths, sp }: { notifications: Notification[]; paths: PortalPaths; sp: Search }) {
  const base = `${paths.home}/notifications`;
  const pageCount = Math.max(1, Math.ceil(notifications.length / PAGE_SIZE));
  const page = Math.min(pageNumber(sp.page), pageCount);
  const unread = notifications.filter((n) => n.readAt === null).length;
  const columns: ListColumn[] = [
    { key: 'kind', header: 'Type', sortable: false },
    { key: 'title', header: 'Notification', sortable: false },
    { key: 'at', header: 'When', sortable: false },
    { key: 'read', header: 'Status', sortable: false },
  ];
  const rows: ListRow[] = notifications.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((n) => ({
    id: n.id,
    name: n.title,
    href: `${paths.home}${n.href}`,
    cells: [
      <Badge key="k" tone={KIND_TONE[n.kind]}>
        {KIND_LABEL[n.kind]}
      </Badge>,
      <TextWithSupport key="t" text={n.title} support={n.message} href={`${paths.home}${n.href}`} />,
      <span key="a" className="whitespace-nowrap">
        {formatDateTime(n.createdAt)}
      </span>,
      n.readAt ? (
        <span key="r" className="text-[#BDBDBD]">
          Read
        </span>
      ) : (
        <Badge key="r" tone="warning">
          Unread
        </Badge>
      ),
    ],
  }));
  return (
    <>
      <PageHeader
        home={{ href: paths.home, label: paths.homeLabel }}
        crumbs={[{ label: 'Notifications' }]}
        title="Notifications"
        description={`${unread} unread · alerts raised on your companies, completed imports and new reports.`}
        actions={
          unread > 0 ? (
            <form action={markNotificationsReadAction}>
              <button type="submit" className="inline-flex h-9 items-center rounded bg-[#F1F1F1] px-3 text-sm text-[#292929] hover:bg-[#E5E5E5]">
                Mark all as read
              </button>
            </form>
          ) : undefined
        }
      />
      <Container>
        <ListTableCard
          title="All notifications"
          columns={columns}
          rows={rows}
          empty={
            <EmptyState
              icon={BellIcon}
              title="Nothing yet"
              description={
                <>
                  Notifications arrive when alerts are raised or imports complete.{' '}
                  <Link href={paths.alerts} className="text-brand-700 hover:underline">
                    See alerts
                  </Link>
                </>
              }
            />
          }
          page={page}
          pageCount={pageCount}
          total={notifications.length}
          totalLabel="notification"
          hrefForPage={(p) => `${base}${queryString({ page: p > 1 ? p : undefined, tab: first(sp.tab) })}`}
        />
      </Container>
    </>
  );
}
