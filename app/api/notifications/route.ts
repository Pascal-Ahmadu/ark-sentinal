import { NextResponse, type NextRequest } from 'next/server';
import { getServices } from '@/lib/server/context';
import { getSession, homeFor } from '@/lib/server/session';

/**
 * The signed-in person's notifications, for the in-app alert pop-up that
 * polls while a page stays open. `unread=1` limits to unread rows and
 * `kind=` to one kind. Session-scoped, so one user never sees another's.
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  const { app } = await getServices();
  const unreadOnly = request.nextUrl.searchParams.get('unread') === '1';
  const kind = request.nextUrl.searchParams.get('kind');
  const rows = (await app.listNotifications(session, unreadOnly)).filter((n) => !kind || n.kind === kind);
  const home = homeFor(session.role);
  return NextResponse.json(
    { notifications: rows.slice(0, 50).map((n) => ({ id: n.id, title: n.title, message: n.message, href: `${home}${n.href}`, at: n.createdAt })) },
    { headers: { 'cache-control': 'no-store' } },
  );
}
