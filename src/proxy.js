import { eligible, routes } from './lib/domains';
import { NextResponse } from 'next/server';
import { ADMIN_COOKIE_NAME, STAFF_COOKIE_NAME, ADMIN_TYPE, STAFF_TYPE, verifySession } from './lib/session';

export function proxy(request) {
  const { pathname } = request.nextUrl;
  const h = new Headers(request.headers);
  h.delete('x-tenant-domain');
  h.delete('x-tenant-slug');
  const host = h.get('host')?.toLowerCase();
  const origin = process.env.APP_ORIGIN;
  const deny = () => new NextResponse(null, { status: 421, headers: { 'Cache-Control': 'private, no-store' } });
  if (!host || (!origin && process.env.NODE_ENV === 'production')) return deny();
  if (origin && host !== new URL(origin).host) {
    const slug = routes().find(([domain]) => domain === host)?.[1];
    if (
      !slug ||
      !eligible(host, slug) ||
      (h.get('x-forwarded-host') && h.get('x-forwarded-host').toLowerCase() !== host)
    )
      return deny();
    const base = '/r/' + slug;
    const method = request.method;
    const write = method === 'POST' && /^\/api\/(orders|reservations|assistant)(?:\/tenant-(track|cancel))?$/.test(pathname);
    const suffix = pathname.startsWith(base + '/') || pathname === base ? pathname.slice(base.length) : pathname;
    const asset = pathname.startsWith('/api/media/' + slug + '/') || /^\/images\/[a-zA-Z0-9_./-]+$/.test(pathname);
    if (write) {
      if (h.get('origin') !== 'https://' + host || h.get('sec-fetch-site') === 'cross-site') return deny();
    } else if (
      !['GET', 'HEAD'].includes(method) ||
      (!asset && !/^(?:|\/|\/(?:menu|gallery|order|reservations|table\/[a-z0-9-]+))$/.test(suffix))
    )
      return deny();
    h.delete('cookie');
    if (request.cookies.get('language')?.value === 'ar') h.set('cookie', 'language=ar');
    h.delete('authorization');
    h.set('x-tenant-domain', host);
    h.set('x-tenant-slug', slug);
    const response = NextResponse.next({ request: { headers: h } });
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('Vary', 'Host, Cookie');
    return response;
  }
  if (h.get('x-forwarded-host') && h.get('x-forwarded-host').toLowerCase() !== host) return deny();
  const proceed = () => NextResponse.next({ request: { headers: h } });
  if (!/^\/(?:admin|platform-admin|r\/[^/]+\/admin)(?:\/|$)/.test(pathname)) return proceed();
  const tenant = pathname.match(/^\/r\/([^/]+)\/admin(?:\/(.*))?$/);
  // Let stale sessions reach login. Only the server can check revocation.
  if (tenant) {
    const restaurantSlug = tenant[1];
    if (tenant[2] === 'login') return proceed();
    const session = verifySession(request.cookies.get(STAFF_COOKIE_NAME)?.value, STAFF_TYPE);
    if (!session || session.restaurantSlug !== restaurantSlug) {
      return NextResponse.redirect(new URL(`/r/${restaurantSlug}/admin/login`, origin || request.url));
    }
  } else if (
    pathname !== '/admin/login' &&
    !verifySession(request.cookies.get(ADMIN_COOKIE_NAME)?.value, ADMIN_TYPE)
  ) {
    return NextResponse.redirect(new URL('/admin/login', origin || request.url));
  }
  return proceed();
}

export const config = {
  matcher: ['/((?!_next/static/|_next/image$|_next/webpack-hmr|images/).*)'],
};
