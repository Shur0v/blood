import { assertLocationPolicy, lockLocationPolicy } from '@/src/backend/services/locationPolicy';
import { neighborhoodsEnabled } from '../services/neighborhoods';
import { sameLocationParent } from '@/src/lib/locationCountry';
import { findLoginUser, normalizeLoginEmail } from '../services/loginEmails';
import { NextResponse } from 'next/server';
import { AuthService } from '../services/AuthService';
import { UserRepository } from '../repositories/UserRepository';
import { sendOtpEmail } from '../utils/mailer';
import { signToken } from '../utils/jwt';
import { RegistrationAreaSchema, verifyLocationProof } from '../utils/locationProof';
import { validateStructuredPhone } from '../utils/phone';
import { MAX_SERVICE_CITIES, buildLockedUntil } from '../services/ServiceCityService';
import { ensureNotRestricted, getFingerprintHash, getIpHash, recordRiskEvent } from '../utils/risk';
import { getPrisma } from '../config/db';
import { resolveSessionCookieDomain } from '../utils/cookieDomain';
import { z } from 'zod';
import { reserveGeneratedProfileCode } from '../services/profileIdentifiers';
import { securityJson, securityRateLimit, securityFailure } from '../utils/security';
import { assertRegistrationAvailable, lockRegistrationIdentity, RegistrationConflict } from '../services/registrationIdentity';
import { Prisma } from '@prisma/client';
import { MedicalError } from '../utils/medicalPrivacy';
import { isCampaignEmail } from '@/src/lib/campaignRegistration';
import { parseCampaignPhone } from '../services/campaignRegistration';
import { campaignCodeKey, findCampaignDonor, findPendingCampaignUser, claimCampaignUser, sendCampaignMobileCode } from '../services/campaignDonorClaim';

const authService = new AuthService();
const userRepo = new UserRepository();

// Zod schemas for strict request validation
const AuthEmail = z.string().trim().email().max(254).refine(email => !isCampaignEmail(email));
const RequestOtpSchema = z.object({
  email: AuthEmail,
  campaignClaim: z.boolean().optional(),
  mode: z.enum(['register', 'login']).optional(),
  mobile: z.string().trim().min(1).max(64).optional(),
  deviceFingerprint: z.string().min(6).max(512).optional(),
});

const VerifyOtpSchema = z.object({
  email: AuthEmail,
  campaignClaim: z.boolean().optional(),
  mode: z.enum(['register', 'login']).optional(),
  otp: z.string().regex(/^\d{6}$/),
  mobileOtp: z.string().regex(/^\d{6}$/).optional(),
  // Registration expansion fallback payload if the user doesn't already exist
  name: z.string().optional(),
  dateOfBirth: z.string().datetime().optional(),
  mobile: z.string().optional(),
  phone: z.object({
    country_name: z.string().min(1),
    country_code: z.string().length(2),
    dial_code: z.string().regex(/^\+\d+$/),
    local_phone_number: z.string().regex(/^\d+$/),
    full_phone_number: z.string().regex(/^\+\d+$/),
  }).optional(),
  bloodGroup: z.string().optional(),
  location: z.object({
    city: z.string().min(1),
    country: z.string().min(1),
    formatted_location: z.string().min(1),
    latitude: z.number(),
    longitude: z.number(),
    provider_place_id: z.string().min(1),
    token: z.string().min(1),
    registrationArea: RegistrationAreaSchema.optional(),
  }).optional(),
  locations: z.array(z.object({
    city: z.string().min(1),
    country: z.string().min(1),
    formatted_location: z.string().min(1),
    latitude: z.number(),
    longitude: z.number(),
    provider_place_id: z.string().min(1),
    token: z.string().min(1),
    registrationArea: RegistrationAreaSchema.optional(),
  })).max(MAX_SERVICE_CITIES).optional(),
  deviceFingerprint: z.string().min(6).max(512).optional(),
});

function authFailure(error: unknown) {
  if (error instanceof RegistrationConflict) {
    return NextResponse.json({ error: error.message, message: error.message, code: error.code, field: error.field }, { status: 409, headers: { 'Cache-Control': 'private, no-store' } });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = JSON.stringify(error.meta?.target || '');
    if (target.includes('email')) return authFailure(new RegistrationConflict('email'));
    if (target.includes('mobile')) return authFailure(new RegistrationConflict('phone'));
  }
  if (error instanceof MedicalError) return securityFailure(error);
  return NextResponse.json({ error: 'We could not complete authentication right now. Please try again shortly.' }, { status: 500, headers: { 'Cache-Control': 'private, no-store' } });
}

export class AuthController {
  
  /**
   * Request OTP Route Logic handler
   * Connects to POST /api/auth/otp/request
   */
  static async requestOtp(req: Request) {
    try {
      const body = await securityJson(req);
      const parsed = RequestOtpSchema.safeParse(body);
      
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid email format provided' }, { status: 400 });
      }

      const { email, deviceFingerprint, mode, mobile, campaignClaim } = parsed.data;
      const fingerprintHash = getFingerprintHash(deviceFingerprint);
      const ipHash = getIpHash(req);
      await securityRateLimit('otp-send-ip',ipHash,60,10*60*1000);
      await securityRateLimit('otp-send-email',email.toLowerCase(),5,10*60*1000);

      const existingUser = await userRepo.findByEmail(email);
      if (campaignClaim && existingUser) throw new RegistrationConflict('email');
      if (mode === 'register' && !existingUser) {
        const normalized = mobile ? parseCampaignPhone(mobile)?.number : undefined;
        const pending = await findPendingCampaignUser(normalized);
        await assertRegistrationAvailable(email, normalized ?? mobile, getPrisma(), pending?.id);
        if (!mobile) return NextResponse.json({ error: 'Please provide your phone number to register.' }, { status: 400 });
      } else if (mode === 'login' && !existingUser) {
        return NextResponse.json({ error: 'No account was found with this email address. Please register first.', code: 'ACCOUNT_NOT_FOUND' }, { status: 404 });
      }
      const restricted = await ensureNotRestricted({
        userId: existingUser?.id,
        fingerprintHash,
        ipHash,
      });
      if (restricted.blocked) {
        await recordRiskEvent({
          eventType: 'RESTRICTED_AUTH_ATTEMPT',
          reason: 'Restricted identity attempted OTP request.',
          userId: existingUser?.id,
          fingerprintHash,
          ipHash,
          scoreDelta: 5,
        });
        return NextResponse.json({ error: 'This identity is restricted from authentication.' }, { status: 403 });
      }

      const otp = authService.generateOTP();
      
      await authService.storeOTP(email, otp);
      await recordRiskEvent({
        eventType: 'OTP_REQUEST',
        reason: 'OTP requested for authentication.',
        fingerprintHash,
        ipHash,
      });
      
      // Dispatch email
      const mailSent = await sendOtpEmail(email, otp);
      if (!mailSent) {
        return NextResponse.json({ error: 'Failed to dispatch email. Please check server configuration.' }, { status: 500 });
      }

      return NextResponse.json({ message: existingUser && mode==='register' ? 'This email already has an account. Enter the code sent to this email to access your existing account.' : 'OTP dispatched successfully', existingAccount: Boolean(existingUser), mode:existingUser?'login':'register' }, { status: 200 });
    } catch (err: any) {
      return authFailure(err);
    }
  }

  /**
   * Verify OTP Route Logic handler
   * Connects to POST /api/auth/otp/verify
   */
  static async verifyOtp(req: Request) {
    try {
      const body = await securityJson(req);
      const parsed = VerifyOtpSchema.safeParse(body);

      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid payload format' }, { status: 400 });
      }

      const { email, otp, mobileOtp, campaignClaim, name, dateOfBirth, mobile, phone, bloodGroup, location, locations, deviceFingerprint, mode } = parsed.data;
      const fingerprintHash = getFingerprintHash(deviceFingerprint);
      const ipHash = getIpHash(req);
      await securityRateLimit('otp-verify-ip',ipHash,100,15*60*1000);
      await securityRateLimit('otp-verify-email',email.toLowerCase(),8,15*60*1000);

      const isValid = await authService.verifyOTP(email, otp);
      if (!isValid) {
        await recordRiskEvent({
          eventType: 'OTP_VERIFY_FAILED',
          reason: 'OTP verify failed or expired.',
          fingerprintHash,
          ipHash,
          scoreDelta: 2,
        });
        return NextResponse.json({ error: 'Invalid or expired OTP code' }, { status: 401 });
      }

      // Check if user exists to fetch ID, otherwise create gracefully if full data is provided
      let targetUser = await userRepo.findByEmail(email);
      let registered = false;

      if (mode === 'login' && !targetUser) return NextResponse.json({ error: 'No account was found with this email address. Please register first.', code: 'ACCOUNT_NOT_FOUND' }, { status: 404 });
      if (targetUser && (mobileOtp || campaignClaim)) throw new RegistrationConflict('email');

      const identityBlocked = await ensureNotRestricted({
        userId: targetUser?.id,
        fingerprintHash,
        ipHash,
      });
      if (identityBlocked.blocked) {
        await recordRiskEvent({
          eventType: 'RESTRICTED_AUTH_ATTEMPT',
          reason: 'Restricted identity attempted OTP verify.',
          userId: targetUser?.id,
          fingerprintHash,
          ipHash,
          scoreDelta: 5,
        });
        return NextResponse.json({ error: 'This account or identity is restricted.' }, { status: 403 });
      }

      const phoneValidation = !targetUser && phone ? validateStructuredPhone(phone) : null;
      if (phoneValidation && !phoneValidation.ok) {
        return NextResponse.json({ error: phoneValidation.error }, { status: 400 });
      }
      const normalizedMobile = phoneValidation?.ok ? phoneValidation.normalized.full_phone_number : mobile;
      const claimMobile = !targetUser && mode === 'register' && normalizedMobile ? parseCampaignPhone(normalizedMobile)?.number : undefined;
      const pending = await findPendingCampaignUser(claimMobile);
      if (pending) {
        if ((await ensureNotRestricted({ userId: pending.id, fingerprintHash, ipHash })).blocked) {
          throw new MedicalError('This account or identity is restricted.', 403);
        }
        const codeKey = campaignCodeKey(email, otp, pending.mobile, 'user:' + pending.id);
        if (!mobileOtp) {
          await sendCampaignMobileCode(codeKey, pending.mobile, ipHash);
          return NextResponse.json({ code: 'MOBILE_OTP_REQUIRED', message: 'Enter the code sent to your mobile number.' }, { status: 202, headers: { 'Cache-Control': 'private, no-store' } });
        }
        await securityRateLimit('campaign-sms-verify-mobile', pending.mobile, 8, 15 * 60_000);
        targetUser = await claimCampaignUser(pending.id, email, otp, pending.mobile, mobileOtp);
        registered = true;
      } else if (campaignClaim) {
        throw new MedicalError('No campaign profile is waiting to be claimed for this number. Check your number or contact BloodNet.', 409);
      }

      if (!targetUser) {
        await assertRegistrationAvailable(email, normalizedMobile);

        // Complete registration if payload contains everything
        const submittedLocations = locations?.length ? locations : (location ? [location] : []);
        if (!name || !dateOfBirth || !normalizedMobile || !bloodGroup || submittedLocations.length === 0) {
          return NextResponse.json({ 
            error: 'User does not exist. Full registration payload required to continue.' 
          }, { status: 404 }); // 404 triggers FE to send full register payload instead of just login
        }

        if (submittedLocations.length > MAX_SERVICE_CITIES) {
          return NextResponse.json({ error: `Maximum ${MAX_SERVICE_CITIES} cities allowed.` }, { status: 400 });
        }

        const validatedLocations = await Promise.all(submittedLocations.map(async item => {
          const locationProof = verifyLocationProof(item.token);
          if (!locationProof) {
            return { ok: false as const, error: 'Your location selection expired or could not be verified. Please select it again.' };
          }

          try {
            await assertLocationPolicy(req, locationProof);
          } catch (error) {
            return { ok: false as const, error: error instanceof MedicalError ? error.message : 'Location verification is temporarily unavailable. Please retry.' };
          }
          const matches =
            locationProof.city === item.city &&
            locationProof.country === item.country &&
            locationProof.formatted_location === item.formatted_location &&
            locationProof.latitude === item.latitude &&
            locationProof.longitude === item.longitude &&
            locationProof.provider_place_id === item.provider_place_id &&
            locationProof.registrationArea?.name === item.registrationArea?.name &&
            locationProof.registrationArea?.placeId === item.registrationArea?.placeId &&
            (!item.registrationArea || await neighborhoodsEnabled());

          if (!matches) {
            return { ok: false as const, error: 'Location payload mismatch. Please select from suggestions only.' };
          }

          return { ok: true as const, data: item };
        }));

        const invalid = validatedLocations.find((item) => !item.ok);
        if (invalid && !invalid.ok) {
          return NextResponse.json({ error: invalid.error, code: 'LOCATION_RESELECT_REQUIRED' }, { status: 400 });
        }

        const readyLocations = validatedLocations
          .filter((item): item is { ok: true; data: z.infer<typeof VerifyOtpSchema>['locations'][number] } => item.ok)
          .map((item) => item.data);
        if (readyLocations.some((item, index) => readyLocations.slice(0, index).some(prior => sameLocationParent(prior, item)))) {
          return NextResponse.json({ error: 'Choose one neighborhood per service city.', code: 'LOCATION_RESELECT_REQUIRED' }, { status: 400 });
        }

        const campaignDonor = await findCampaignDonor(normalizedMobile);
        if (campaignDonor && !mobileOtp) {
          await sendCampaignMobileCode(campaignCodeKey(email, otp, campaignDonor.mobile, campaignDonor.id), campaignDonor.mobile, ipHash);
          return NextResponse.json({ code: 'MOBILE_OTP_REQUIRED', message: 'Enter the code sent to your mobile number.' }, { status: 202, headers: { 'Cache-Control': 'private, no-store' } });
        }
        if (mobileOtp) {
          if (!campaignDonor) throw new MedicalError('This mobile verification has expired. Start registration again.', 409);
          await securityRateLimit('campaign-sms-verify-mobile', campaignDonor.mobile, 8, 15 * 60_000);
        }

        if (fingerprintHash) {
          const device = await getPrisma().deviceFingerprint.findUnique({
            where: { fingerprint_hash: fingerprintHash },
          });
          if ((device?.signup_count ?? 0) >= 4) {
            await recordRiskEvent({
              eventType: 'ACCOUNT_CREATION_LIMIT_HIT',
              reason: 'Signup attempted above device threshold.',
              fingerprintHash,
              ipHash,
              scoreDelta: 15,
            });
          }
        }

        const firstLocation = readyLocations[0];
        targetUser = await getPrisma().$transaction(async (tx) => {
          for (const item of readyLocations) await lockLocationPolicy(tx, req, verifyLocationProof(item.token));
          await lockRegistrationIdentity(tx, email, normalizedMobile);
          const currentDonor = await findCampaignDonor(normalizedMobile, tx);
          if (currentDonor?.id !== campaignDonor?.id) throw new MedicalError('The matching donor listing changed. Verify your email again to restart.', 409);
          if (currentDonor && (!mobileOtp || !await authService.consumeOTP(campaignCodeKey(email, otp, currentDonor.mobile, currentDonor.id), mobileOtp, tx))) {
            throw new MedicalError('Invalid or expired mobile code.', 401);
          }
          if (!await authService.consumeOTP(email, otp, tx)) throw new MedicalError('Invalid or expired email code. Start registration again.', 401);
          const profileCode = await reserveGeneratedProfileCode(tx);
          const created = await tx.user.create({
            data: {
              profile_code: profileCode,
              name,
              email,
              mobile: currentDonor?.mobile ?? normalizedMobile,
              ...(currentDonor && { is_active_donor: currentDonor.is_active_donor }),
              date_of_birth: new Date(dateOfBirth),
              ...(phoneValidation?.ok && {
                phone_country_name: phoneValidation.normalized.country_name,
                phone_country_code: phoneValidation.normalized.country_code,
                phone_dial_code: phoneValidation.normalized.dial_code,
                phone_local_number: phoneValidation.normalized.local_phone_number,
              }),
              blood_group: bloodGroup,
              location_city: firstLocation.city,
              location_country: firstLocation.country,
              location_formatted: firstLocation.formatted_location,
              location_lat: firstLocation.latitude,
              location_lng: firstLocation.longitude,
              place_id: firstLocation.provider_place_id,
              registration_area: firstLocation.registrationArea?.name,
              registration_area_place_id: firstLocation.registrationArea?.placeId,
              health_data: {
                ...(currentDonor && { claimed_manual_donor_id: currentDonor.id, mobile_verified_at: new Date().toISOString() }),
                location_formatted: firstLocation.formatted_location,
                location_provider: 'geoapify',
                service_city_count: readyLocations.length,
                ...(phoneValidation?.ok && {
                  phone: {
                    country_name: phoneValidation.normalized.country_name,
                    country_code: phoneValidation.normalized.country_code,
                    dial_code: phoneValidation.normalized.dial_code,
                    local_phone_number: phoneValidation.normalized.local_phone_number,
                    full_phone_number: phoneValidation.normalized.full_phone_number,
                  },
                }),
              },
            },
          });

          if (currentDonor) {
            await tx.manualBloodDonor.update({ where: { id: currentDonor.id }, data: { is_active_donor: false } });
          }

          await tx.profileIdentifier.update({ where: { code: profileCode }, data: { user_id: created.id } });
          // Aggregate USA account creation only; no patient or contact identifiers enter analytics.
          if(firstLocation.country.trim().toLowerCase()==='united states')await tx.analyticsClickLog.create({data:{page:'us',component:'USA Registration Completed',device_type:'server'}});
          await tx.userServiceCity.createMany({
            data: readyLocations.map((item, index) => ({
              user_id: created.id,
              city: item.city,
              country: item.country,
              formatted_location: item.formatted_location,
              lat: item.latitude,
              lng: item.longitude,
              provider_place_id: item.provider_place_id,
              neighborhood_name: item.registrationArea?.name,
              neighborhood_place_id: item.registrationArea?.placeId,
              created_at: new Date(Date.now() + index),
              locked_until: buildLockedUntil(),
            })),
            skipDuplicates: true,
          });

          if (fingerprintHash) {
            await tx.deviceFingerprint.upsert({
              where: { fingerprint_hash: fingerprintHash },
              update: {
                last_seen_at: new Date(),
                signup_count: { increment: 1 },
              },
              create: {
                fingerprint_hash: fingerprintHash,
                signup_count: 1,
                last_seen_at: new Date(),
              },
            });
          }

          await tx.networkFingerprint.upsert({
            where: { ip_hash: ipHash },
            update: {
              last_seen_at: new Date(),
            },
            create: {
              ip_hash: ipHash,
              last_seen_at: new Date(),
            },
          });

          return created;
        });
        registered = true;

        await recordRiskEvent({
          eventType: 'ACCOUNT_CREATED',
          reason: 'New account created via OTP verification.',
          userId: targetUser.id,
          fingerprintHash,
          ipHash,
          scoreDelta: 0,
        });
      }

      if (!targetUser) throw new MedicalError('Account could not be authenticated.', 401);
      // New accounts consume their codes in the account transaction. Existing sign-ins consume the email code here.
      if (!registered && !await getPrisma().$transaction(async tx=>{await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`registration-email:${normalizeLoginEmail(email)}`},0))`;const current=await findLoginUser(email,tx);return current?.id===targetUser!.id&&await authService.consumeOTP(email,otp,tx);})) return NextResponse.json({ error: 'Invalid or expired OTP code' }, { status: 401 });
      // Mint Custom JWT Token
      const token = signToken({ user_id: targetUser.id, role: 'USER' });

      // Build strictly secure HTTP-only response payload
      const response = NextResponse.json({ 
        message: 'Authentication successful',
        user: { id: targetUser.id, name: targetUser.name, email: targetUser.email, role: 'USER' },
        sessionToken: token,
      }, { status: 200 });

      // Append cookie headers natively
      // Secure logic evaluates string correctly. Exp in 7 days matching JWT.
      response.cookies.set({
        name: 'bloodnet_session',
        value: token,
        httpOnly: true,
        path: '/',
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        domain: resolveSessionCookieDomain(),
        maxAge: 365 * 24 * 60 * 60, // 1 year in seconds
      });

      // OTP should be consumed only after full auth process succeeds

      return response;
    } catch (err: any) {
      return authFailure(err);
    }
  }

  /**
   * Immediate logout capability dumping session cookies
   * Connects to POST /api/auth/logout
   */
  static async logout() {
    const response = NextResponse.json({ message: 'Logged out successfully' }, { status: 200 });
    response.cookies.delete('bloodnet_session');
    const domain = resolveSessionCookieDomain();
    if (domain) {
      response.cookies.delete({
        name: 'bloodnet_session',
        path: '/',
        domain,
      });
    }
    return response;
  }
}
