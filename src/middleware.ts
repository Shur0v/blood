import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isAllowedWriteRequest } from './lib/requestSecurity';
import { isDiscoveryPath } from './lib/discoveryRoutes';
import { canonicalAliasUrl } from './lib/canonicalOrigin';
import {readMaintenance,maintenanceAllows,maintenanceHtml} from './lib/maintenanceState.server';

const SUPPORTED_LOCALES = ['en', 'bn', 'ja', 'es', 'de'] as const;
const DEFAULT_LOCALE = 'en';
const LOCALE_COOKIE = 'bloodnet_locale';

const isStaticAsset = (pathname: string) =>
  pathname.startsWith('/_next') ||
  pathname.startsWith('/favicon') ||
  pathname.startsWith('/images') ||
  pathname.startsWith('/uploads') ||
  pathname.startsWith('/public');

const pickLocaleFromHeader = (header: string | null): string => {
  if (!header) return DEFAULT_LOCALE;
  const candidates = header
    .split(',')
    .map((part) => part.trim().split(';')[0].toLowerCase())
    .filter(Boolean);

  for (const candidate of candidates) {
    const base = candidate.split('-')[0];
    if ((SUPPORTED_LOCALES as readonly string[]).includes(candidate)) return candidate;
    if ((SUPPORTED_LOCALES as readonly string[]).includes(base)) return base;
  }
  return DEFAULT_LOCALE;
};

const applySecurityHeaders = (response: NextResponse, isApiRoute: boolean, preview: boolean) => {
  const isProd = process.env.NODE_ENV === 'production';
  const csp = [
    "default-src 'self'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    `script-src 'self' ${isProd ? '' : "'unsafe-eval'"} 'unsafe-inline' https:`,
    "style-src 'self' 'unsafe-inline' https:",
    "connect-src 'self' https:",
    preview ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ]
    .join('; ')
    .replace(/\s+/g, ' ')
    .trim();

  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Frame-Options', preview ? 'SAMEORIGIN' : 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self)');
  if (isProd) {
    response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }

  if (isApiRoute) {
    if (response.headers.get('Cache-Control')) return;
    if (response.headers.get('X-Accel-Buffering')) return;
    if (response.headers.get('Content-Type')?.includes('text/event-stream')) return;
    if (response.headers.get('Content-Disposition')) return;
    response.headers.set('Cache-Control', 'no-store');
  }
};

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if(readMaintenance().enabled&&!maintenanceAllows(pathname,request.method)){
    const headers={'Cache-Control':'private, no-store','Retry-After':'60','X-Robots-Tag':'noindex,nofollow','Content-Type':pathname.startsWith('/api/')?'application/json':'text/html; charset=utf-8'};
    return new NextResponse(pathname.startsWith('/api/')?JSON.stringify({success:false,message:'Software Under Maintenance. Please retry later.'}):maintenanceHtml(),{status:503,headers});
  }
  const publicOrigin=process.env.NEXT_PUBLIC_BASE_URL||process.env.NEXT_PUBLIC_SITE_URL||(process.env.NODE_ENV==='production'?'https://bloodnet.live':undefined);
  const canonical = canonicalAliasUrl(request.url, request.headers.get('host'), publicOrigin);
  if (canonical && ['GET', 'HEAD'].includes(request.method)) return NextResponse.redirect(canonical, 301);
  if(pathname.startsWith('/api/')&&!isAllowedWriteRequest(request,publicOrigin))return NextResponse.json({success:false,message:'Cross-origin request rejected.'},{status:403,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  const isolated = /^\/(presentation|incidents|government)(\/|$)/.test(pathname);
  const response = NextResponse.next();
  if(isolated){
    response.headers.set('Cache-Control','private, no-store');
    response.headers.set('X-Robots-Tag','noindex, nofollow');
  }

  if (!isStaticAsset(pathname)) {
    const existingLocale = request.cookies.get(LOCALE_COOKIE)?.value;
    const locale =
      existingLocale && (SUPPORTED_LOCALES as readonly string[]).includes(existingLocale)
        ? existingLocale
        : pickLocaleFromHeader(request.headers.get('accept-language'));

    if (!existingLocale || existingLocale !== locale) {
      response.cookies.set(LOCALE_COOKIE, locale, {
        path: '/',
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    response.headers.set('X-BloodNet-Locale', locale);
  }

  if (/^\/(donors|private|admin|admin-dashboard|dashboard|claim-donor)(?:\/|$)/.test(pathname)) response.headers.set('Cache-Control','private, no-store');
  const isApiRoute = pathname.startsWith('/api/');
  if (isApiRoute || /^\/(admin|admin-dashboard|dashboard|account|profile|private|login|register|claim-donor|user|settings|checkout|payment|success|failed|backup|trash)(\/|$)/.test(pathname) || request.nextUrl.searchParams.has('profile') || request.nextUrl.searchParams.has('heatmapPreview') || request.nextUrl.searchParams.has('donorExplore')) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  if (
    pathname.startsWith('/api/admin/') ||
    pathname.startsWith('/api/management/') ||
    pathname.startsWith('/api/auth/') ||
    pathname.startsWith('/api/campaign/') ||
    pathname.startsWith('/api/integrations/') ||
    pathname.startsWith('/api/users/') ||
    pathname === '/api/public/donors' ||
    pathname === '/api/public/organ-donors' ||
    pathname === '/api/public/organ-requests' ||
    pathname.startsWith('/api/location/')
  ) {
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
  const preview = (request.nextUrl.searchParams.get('heatmapPreview') === '1' && !/^\/(api|admin-dashboard|dashboard|profile)(\/|$)/.test(pathname)) || (request.nextUrl.searchParams.get('donorExplore') === '1' && isDiscoveryPath(pathname));
  if (preview) response.headers.set('Cache-Control', 'no-store');
  applySecurityHeaders(response, isApiRoute, preview);
  if (isolated || pathname.endsWith('/workspace/incidents')) {
    const policy = response.headers.get('Content-Security-Policy');
    if (policy) response.headers.set('Content-Security-Policy', policy + "; worker-src 'self' blob:");
  }

  return response;
}

export const config = {
  runtime: 'nodejs',
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
