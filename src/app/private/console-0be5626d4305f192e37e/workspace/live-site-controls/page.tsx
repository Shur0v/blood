'use client';

import { Suspense, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import AdminRegionNav from '@/src/components/AdminRegionNav';
import { AdminSwitchHelp, PlatformSwitchHelp } from '@/src/components/AdminSwitchHelp';
import SupportSectionControl from '@/src/components/SupportSectionControl';
import DonorBroadcastControl from '@/src/components/DonorBroadcastControl';
import RegionalContentEditor from '@/src/components/RegionalContentEditor';
import HomepageContentEditor from '@/src/components/HomepageContentEditor';
import PublicContentEditor from '@/src/components/PublicContentEditor';
import PatientIdVisibilityControl from '@/src/components/PatientIdVisibilityControl';
import CityRequestVisibilityControl from '@/src/components/CityRequestVisibilityControl';
import DiscoveryVisibilityControl from '@/src/components/DiscoveryVisibilityControl';
import { ADMIN_REGIONS, parseAdminRegion } from '@/src/lib/adminRegions';
import { ADMIN_WORKSPACE } from '@/src/lib/adminNotifications';
import { platformSwitches } from '@/src/lib/platformSwitches';
import AdsControls from '../ads-control/page';
import ThemeControls from '../theme-control/page';
import SliderControls from '../slider-manager/page';
import FaqControls from '../faq/page';
import BlogControls from '../write-blog/page';
import UserControls from '../users/page';
import BloodEntryControls from '../manual-blood-donor/page';
import OrganEntryControls from '../manual-organ-donor/page';

const page = ADMIN_WORKSPACE + '/live-site-controls';

function ControlPanel({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  return <section className="space-y-3 rounded-2xl border p-4">
    <AdminSwitchHelp label={label} control={<button type="button" className="admin-action"
      aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{label}</button>}>
      <PlatformSwitchHelp name={id} />
    </AdminSwitchHelp>
    {expanded && children}
  </section>;
}

function SiteControls() {
  const region = parseAdminRegion(useSearchParams().get('region'));
  if (!region) return <p role="alert">Invalid region. <Link href={page}>Open Global controls</Link></p>;
  const global = region === 'global';
  return <main className="space-y-5">
    <header><h1 className="text-3xl font-semibold">Live Site Controls</h1>
      <Link className="underline" href={ADMIN_WORKSPACE + '?region=' + region}>Back to {ADMIN_REGIONS[region].label} Overview</Link>
    </header>
    <AdminRegionNav region={region} path={page} />
    <div key={region} className="space-y-5">
      <SupportSectionControl region={region} />
      <DonorBroadcastControl region={region} />
      <section id="customizer" className="space-y-3">
        <h2 className="text-xl font-semibold">{ADMIN_REGIONS[region].label} Customizer</h2>
        {global ? <ControlPanel id="home-sections" label="Homepage content and visibility"><HomepageContentEditor /></ControlPanel>
          : <ControlPanel id="regional-sections" label="Page content, images and publishing"><RegionalContentEditor region={region} initialCountry={ADMIN_REGIONS[region].country} /></ControlPanel>}
        <ControlPanel id="booking" label="Public service content and regional availability"><PublicContentEditor initialCountry={global ? undefined : ADMIN_REGIONS[region].country} /></ControlPanel>
      </section>
      {global ? <>
        <ControlPanel id="discovery" label="Floating discovery button"><DiscoveryVisibilityControl /></ControlPanel>
        <ControlPanel id="patient-id" label="Patient ID visibility"><PatientIdVisibilityControl /></ControlPanel>
        <ControlPanel id="city-request" label="Regional request preparation visibility"><CityRequestVisibilityControl /></ControlPanel>
        <ControlPanel id="site-theme" label="Public theme"><ThemeControls /></ControlPanel>
        <ControlPanel id="ads-master" label="Ads and placements"><AdsControls /></ControlPanel>
        <ControlPanel id="slide-active" label="Homepage slider publication"><SliderControls /></ControlPanel>
        <ControlPanel id="faq-active" label="FAQ publication"><FaqControls /></ControlPanel>
        <ControlPanel id="blog-status" label="Article publication"><BlogControls /></ControlPanel>
        <ControlPanel id="profile-published" label="Public donor profiles, visibility and account availability"><UserControls /></ControlPanel>
        <ControlPanel id="manual-status" label="Manual blood entries"><BloodEntryControls /></ControlPanel>
        <ControlPanel id="organ-selection" label="Manual organ entries"><OrganEntryControls /></ControlPanel>
        <section className="rounded-2xl border p-5"><h2 className="font-semibold">Operator controls</h2>
          <ul className="mt-3 space-y-3">
            {platformSwitches.filter(item => ['maintenance-control'].includes(item.id)).map(item =>
              <li key={item.id}><AdminSwitchHelp label={item.label} control={<Link className="underline" href={item.href}>{item.label}</Link>}><PlatformSwitchHelp name={item.id} /></AdminSwitchHelp></li>)}
          </ul>
        </section>
      </> : <p>Discovery, patient IDs, request preparation, site-wide theme, ads and homepage sliders are managed in <Link className="underline" href={page + '?region=global'}>Global controls</Link>.</p>}
    </div>
  </main>;
}

export default function LiveSiteControlsPage() {
  return <Suspense fallback={<p>Loading controls…</p>}><SiteControls /></Suspense>;
}
