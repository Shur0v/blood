import { getPrisma } from '@/src/backend/config/db';
import type { AdminRegion } from './adminRegions';

function checkoutUrl(value: string | undefined): URL | null {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

const isLemonSqueezy = (host: string) => host === 'lemonsqueezy.com' || host.endsWith('.lemonsqueezy.com');

export async function getSupportSection(scope: AdminRegion) {
  const suffix = scope.toUpperCase();
  const book = checkoutUrl(process.env.BLOODNET_BOOK_CHECKOUT_URL);
  const aid = checkoutUrl(process.env['BLOODNET_PATIENT_AID_CHECKOUT_' + suffix]);
  const aidHost = process.env.BLOODNET_PATIENT_AID_APPROVED_HOST?.trim().toLowerCase();
  const bookUrl = book && isLemonSqueezy(book.hostname) && /^\/checkout\/buy\/[^/]+\/?$/.test(book.pathname)
    ? book.href : null;
  const aidUrl = aid && aid.hostname === aidHost && !isLemonSqueezy(aid.hostname) ? aid.href : null;
  const settings = await getPrisma().supportSectionSettings.findUnique({ where: { scope } });
  const requestedAid = settings?.patient_aid ?? false;
  const patientAid = requestedAid && Boolean(aidUrl);
  return {
    requestedAid, patientAid, patientAidReady: Boolean(aidUrl),
    checkout: patientAid ? aidUrl : bookUrl,
  };
}
