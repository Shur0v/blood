'use client';

import { useEffect, useState } from 'react';
import { ADMIN_REGIONS, type AdminRegion } from '@/src/lib/adminRegions';
import { AdminSwitchHelp } from './AdminSwitchHelp';

type Section = { requestedAid: boolean; patientAid: boolean; patientAidReady: boolean; checkoutReady: boolean };

export default function SupportSectionControl({ region }: { region: AdminRegion }) {
  const [section, setSection] = useState<Section>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(false);
  const api = '/api/admin/support-section?region=' + region;
  useEffect(() => {
    const request = new AbortController();
    fetch(api, { cache: 'no-store', signal: request.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error('Could not load the support section setting.');
      if (!request.signal.aborted) setSection(body.data);
    }).catch(error => { if (!request.signal.aborted) setMessage(error.message); });
    return () => request.abort();
  }, [api]);

  async function toggle() {
    if (!section || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(api, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientAid: !section.requestedAid }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not save the support section setting.');
      setSection(body.data);
      setMessage(body.data.patientAid ? 'Patient Aid published.' : 'Books published.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save the support section setting.');
    } finally { setBusy(false); }
  }

  return <section className="rounded-2xl border p-5">
    <h2 className="mb-2 text-lg font-semibold">Books / Patient Aid</h2>
    <AdminSwitchHelp label="Books / Patient Aid" control={<button type="button" role="switch"
      aria-label="Publish Patient Aid" aria-checked={section?.requestedAid ?? false}
      disabled={!section || busy || (!section.requestedAid && !section.patientAidReady)}
      className="admin-action disabled:opacity-50" onClick={() => void toggle()}>Publish Patient Aid</button>}>
      <p>Applies to the support section for {ADMIN_REGIONS[region].label}. On publishes Patient Aid through an independently approved hosted checkout. Off restores the book design and its configured checkout. Saves immediately and takes effect on the next visit. The section’s visibility setting still applies.</p>
    </AdminSwitchHelp>
    <p className="my-2">{section ? `Live mode · ${section.patientAid ? 'Patient Aid' : 'Books'}` : 'Loading saved mode…'}</p>
    {(region === 'nepal' || region === 'us') && <p>This edition’s country landing displays the support block when Patient Aid is published.</p>}
    {section && !section.patientAidReady && <p>Configure an approved patient-aid checkout to publish this mode.</p>}
    {section && !section.checkoutReady && <p>The current mode has no configured checkout.</p>}
    <button type="button" className="admin-action mt-3" aria-expanded={preview} onClick={() => setPreview(!preview)}>Preview Patient Aid</button>
    {preview && <div className="mt-3 rounded-xl border p-4">
      <strong>Help Patients Access Medical Care</strong>
      <p>Contribute to BloodNet’s patient-aid fund for people who need help with medical expenses.</p>
      <p>Donate to Patient Aid · Preview</p>
    </div>}
    {message && <p role="status" className="mt-2">{message}</p>}
  </section>;
}
