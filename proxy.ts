import { NextResponse, type NextRequest } from 'next/server';

/**
 * Optimistic auth routing (auth guide: "Optimistic checks with Proxy").
 * Only checks that a session cookie exists; every page still verifies the
 * session against the database through requireSession().
 */

const SESSION_COOKIE = 'ark_session';
const PORTAL_PREFIXES = ['/officer', '/manager', '/company', '/settings'];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const isPortal = PORTAL_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (isPortal && !hasCookie) {
    const login = new URL('/login', request.url);
    login.searchParams.set('next', pathname);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/officer/:path*', '/manager/:path*', '/company/:path*', '/settings/:path*'],
};
