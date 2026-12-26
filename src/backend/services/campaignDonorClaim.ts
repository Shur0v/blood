import { Prisma } from '@prisma/client';
import { isCampaignEmail } from '@/src/lib/campaignRegistration';
import { lockRegistrationIdentity } from './registrationIdentity';
import { normalizeLoginEmail } from './loginEmails';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { getPrisma } from '../config/db';
import { AuthService } from './AuthService';
import { MedicalError } from '../utils/medicalPrivacy';
import { securityDigest, securityRateLimit } from '../utils/security';

const codes = new AuthService();

export async function findCampaignDonor(mobile: string, tx?: Prisma.TransactionClient) {
  if (!/^[+\d\s().-]+$/.test(mobile)) return null;
  const internationalDigits = mobile.replace(/\D/g, '').replace(/^00/, '');
  const phone = parsePhoneNumberFromString('+' + internationalDigits, { extract: false });
  if (!phone?.isValid()) return null;
  const digits = phone.number.slice(1);
  const donorRows = await (tx ?? getPrisma()).$queryRaw<Array<{ id: string; is_active_donor: boolean }>>`
    SELECT id, is_active_donor FROM "ManualBloodDonor"
    WHERE mobile = ${phone.number}
      OR (mobile ~ '^[+0-9[:space:]().-]+$' AND regexp_replace(regexp_replace(mobile, '[^0-9]', '', 'g'), '^00', '') = ${digits})
      OR (phone_dial_code IS NOT NULL AND phone_local_number IS NOT NULL
        AND regexp_replace(phone_dial_code || phone_local_number, '[^0-9]', '', 'g') = ${digits})
    LIMIT 2 ${tx ? Prisma.sql`FOR UPDATE` : Prisma.empty}
  `;
  if (donorRows.length > 1) throw new MedicalError('This number has more than one donor listing. Contact BloodNet support to complete registration.', 409);
  return donorRows[0] ? { ...donorRows[0], mobile: phone.number } : null;
}

export async function findPendingCampaignUser(mobile?: string, tx?: Prisma.TransactionClient) {
  if (!mobile || !/^\+8801[3-9]\d{8}$/.test(mobile)) return null;
  const user = await (tx ?? getPrisma()).user.findUnique({ where: { mobile } });
  return user && isCampaignEmail(user.email) ? user : null;
}

export async function claimCampaignUser(userId: string, email: string, emailOtp: string, mobile: string, mobileOtp: string) {
  return getPrisma().$transaction(async tx => {
    await lockRegistrationIdentity(tx, email, mobile, userId);
    const pending = await findPendingCampaignUser(mobile, tx);
    if (!pending || pending.id !== userId) throw new MedicalError('The campaign profile changed. Start verification again.', 409);
    if (await tx.restrictedIdentity.findFirst({ where: { user_id: userId, is_active: true }, select: { id: true } })) {
      throw new MedicalError('This account is restricted.', 403);
    }
    if (!await codes.consumeOTP(campaignCodeKey(email, emailOtp, mobile, 'user:' + userId), mobileOtp, tx)) {
      throw new MedicalError('Invalid or expired mobile code.', 401);
    }
    if (!await codes.consumeOTP(email, emailOtp, tx)) throw new MedicalError('Invalid or expired email code. Start verification again.', 401);
    const health = pending.health_data && typeof pending.health_data === 'object' && !Array.isArray(pending.health_data) ? pending.health_data : {};
    const user = await tx.user.update({ where: { id: userId, email: pending.email }, data: {
      email: normalizeLoginEmail(email), health_data: { ...health, mobile_verified_at: new Date().toISOString() },
    } });
    await tx.authRiskEvent.create({ data: { user_id: userId, event_type: 'CAMPAIGN_DONOR_CLAIMED', reason: 'Donor verified email and mobile ownership.', score_delta: 0 } });
    return user;
  });
}

export function campaignCodeKey(email: string, emailOtp: string, mobile: string, donorId: string) {
  return 'campaign-mobile:' + securityDigest(JSON.stringify([email, emailOtp, mobile, donorId]));
}

export async function sendCampaignMobileCode(key: string, mobile: string, ipHash: string) {
  const url = URL.parse(process.env.CAMPAIGN_SMS_GATEWAY_URL || '');
  const token = process.env.CAMPAIGN_SMS_GATEWAY_TOKEN?.trim();
  if (!url || url.protocol !== 'https:' || url.username || url.password || !token) {
    throw new MedicalError('Mobile verification is currently unavailable. Please try again later.', 503);
  }
  await securityRateLimit('campaign-sms-ip', ipHash, 15, 15 * 60_000);
  await securityRateLimit('campaign-sms-mobile', mobile, 3, 15 * 60_000);
  await securityRateLimit('campaign-sms-resend', mobile, 1, 60_000);

  const code = codes.generateOTP();
  const expires = await codes.storeOTP(key, code, 5 * 60_000);
  try {
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ to: mobile, message: `BloodNet mobile verification code: ${code}. It expires in 5 minutes. Do not share this code.` }),
    });
    if (!response.ok || (await response.json())?.accepted !== true) throw new Error('SMS dispatch rejected.');
  } catch {
    await getPrisma().otpVerification.deleteMany({ where: { email: key, expires_at: expires } });
    throw new MedicalError('We could not send the mobile code. Wait a minute and try again.', 503);
  }
}
