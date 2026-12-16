import { NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, STAFF_COOKIE_NAME, ADMIN_TYPE, STAFF_TYPE, verifySession } from './lib/session';

export function proxy(request) {
  const { pathname } = request.nextUrl;
  const tenant = pathname.match(/^\/r\/([^/]+)\/admin(?:\/(.*))?$/);
  // Let stale sessions reach login. Only the server can check revocation.
  if (tenant) {
    const restaurantSlug = tenant[1];
    if (tenant[2] === 'login') return NextResponse.next();
    const session = verifySession(request.cookies.get(STAFF_COOKIE_NAME)?.value, STAFF_TYPE);
    if (!session || session.restaurantSlug !== restaurantSlug) {
      return NextResponse.redirect(new URL(`/r/${restaurantSlug}/admin/login`, request.url));
    }
  } else if (pathname !== '/admin/login' &&
      !verifySession(request.cookies.get(ADMIN_COOKIE_NAME)?.value, ADMIN_TYPE)) {
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/platform-admin/:path*', '/r/:restaurantSlug/admin/:path*'],
};
