import { type NextRequest, NextResponse } from 'next/server';

const SESSION_COOKIE = 'tien_session';
const PROTECTED_PATHS = ['/admin', '/account', '/reservation/history'];
const CANONICAL_ORIGIN = 'https://tiensalon.my.id';
const REDIRECT_HOSTS = new Set(['tien-salon.vercel.app', 'www.tiensalon.my.id']);

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const rawHost = (
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    request.nextUrl.hostname
  ).toLowerCase();
  const host = rawHost.split(':')[0];

  if (REDIRECT_HOSTS.has(host) && !pathname.startsWith('/api/')) {
    const targetPath = pathname === '/home' || pathname === '/home/' ? '/' : pathname;
    return NextResponse.redirect(new URL(`${targetPath}${search}`, CANONICAL_ORIGIN), 308);
  }

  if (pathname === '/home' || pathname === '/home/') {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url, 308);
  }

  if (!PROTECTED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return NextResponse.next();
  }

  const hasSessionCookie = request.cookies.has(SESSION_COOKIE);
  if (hasSessionCookie) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = '/auth';
  url.searchParams.set('redirect', pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
