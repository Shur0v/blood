'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { normalizeBanglaDigits } from '@/src/lib/campaignRegistration';

const field = 'mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:outline-2 focus:outline-rose-700';
const button = 'rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-900 disabled:opacity-50';

export function CampaignClaimForm() {
  const [stage, setStage] = useState<'contact' | 'email' | 'mobile' | 'done'>('contact');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [mobileCode, setMobileCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const payload = { email: email.trim(), mobile: normalizeBanglaDigits(mobile).trim(), mode: 'register', campaignClaim: true };
      const response = await fetch('/api/auth/otp/' + (stage === 'contact' ? 'request' : 'verify'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(stage === 'contact' ? payload : {
          ...payload, otp: normalizeBanglaDigits(emailCode),
          ...(stage === 'mobile' && { mobileOtp: normalizeBanglaDigits(mobileCode) }),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || result.message || 'Verification could not be completed.');
      if (stage === 'contact') setStage('email');
      else if (response.status === 202 && result.code === 'MOBILE_OTP_REQUIRED') setStage('mobile');
      else setStage('done');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Verification could not be completed.');
    } finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-rose-50 px-4 py-20 text-slate-900">
    <section className="mx-auto max-w-md space-y-5 rounded-2xl border border-rose-100 bg-white p-6">
      <p className="text-sm font-semibold text-rose-800">BloodNet campaign donors</p>
      <h1 className="text-2xl font-bold">Claim your donor profile</h1>
      {stage === 'done' ? <div className="space-y-3"><p>Your account is ready. Your campaign details and availability are in your BloodNet profile.</p><Link className={button + ' inline-block'} href="/">Go to BloodNet</Link></div> :
        <form onSubmit={next} className="space-y-4">
          {stage === 'contact' && <>
            <p className="text-sm text-slate-700">Enter the mobile number you gave the campaign team and an email you can access.</p>
            <label className="block text-sm font-medium">Bangladesh mobile number<input className={field} type="tel" autoComplete="tel" required maxLength={32} value={mobile} onChange={event => setMobile(event.target.value)} /></label>
            <label className="block text-sm font-medium">Email address<input className={field} type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>
          </>}
          {stage === 'email' && <label className="block text-sm font-medium">Six-digit email code<input className={field} inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={6} value={emailCode} onChange={event => setEmailCode(normalizeBanglaDigits(event.target.value).replace(/\D/g, ''))} /></label>}
          {stage === 'mobile' && <label className="block text-sm font-medium">Six-digit mobile code<input className={field} inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={6} value={mobileCode} onChange={event => setMobileCode(normalizeBanglaDigits(event.target.value).replace(/\D/g, ''))} /></label>}
          {error && <p className="text-sm text-rose-900" role="alert">{error}</p>}
          <button disabled={busy} className={button} type="submit">{busy ? 'Working…' : stage === 'contact' ? 'Send email code' : stage === 'email' ? 'Verify email and text my phone' : 'Verify mobile and claim profile'}</button>
          {stage !== 'contact' && <button type="button" disabled={busy} className="ml-2 text-sm font-semibold underline" onClick={() => { setStage('contact'); setEmailCode(''); setMobileCode(''); setError(''); }}>Start over</button>}
        </form>}
    </section>
  </main>;
}
