import { verifyToken, type JwtPayload } from './jwt';
import { CAMPAIGN_ROLE } from '@/src/lib/campaignRegistration';

export const SESSION_COOKIE = 'bloodnet_session';
export const ADMIN_ROLES = ['ADMIN', 'MANAGER'] as const;
export const USER_ROLE = 'USER' as const;

const extractCookies = (cookieHeader: string | null): Record<string, string> => {
  if (!cookieHeader) {
    return {};
  }

  return cookieHeader.split(';').reduce<Record<string, string>>((acc, entry) => {
    const [rawKey, ...rawValue] = entry.trim().split('=');
    if (!rawKey) {
      return acc;
    }
    try { acc[rawKey] = decodeURIComponent(rawValue.join('=') || ''); } catch { /* Ignore malformed, unauthenticated cookies. */ }
    return acc;
  }, {});
};

export const readRequestCookie = (req: Request, name: string) => extractCookies(req.headers.get('cookie'))[name] || null;

export const extractTokenFromRequest = (req: Request): string | null => {
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const bearerToken = authHeader.slice('Bearer '.length).trim();
    if (bearerToken) {
      return bearerToken;
    }
  }

  return readRequestCookie(req, SESSION_COOKIE);
};

export const getSessionFromRequest = (req: Request): JwtPayload | null => {
  const token = extractTokenFromRequest(req);
  if (!token) {
    return null;
  }
  const session = verifyToken(token);
  return session?.role === CAMPAIGN_ROLE ? null : session;
};

export const hasRequiredRole = (session: JwtPayload, allowedRoles: readonly string[]): boolean => {
  return allowedRoles.includes(session.role);
};
