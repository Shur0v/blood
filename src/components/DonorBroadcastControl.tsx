'use client';

import { useEffect, useState } from 'react';
import { type AdminRegion, ADMIN_REGIONS } from '@/src/lib/adminRegions';
import { AdminSwitchHelp } from './AdminSwitchHelp';
import { broadcastMessage, broadcastSegments, BROADCAST_TEMPLATES, BROADCAST_TEMPLATE_LABELS } from '@/src/lib/donorBroadcast';

type Operation = { id: string; region: string; coverage: number; status: string; simulated_count: number; created_at: string };
type Setting = { enabled: boolean; mode: string; orders: Operation[];
  legacy: { id: string; status: string; created_at: string; Branch: { name: string } }[] };

export default function DonorBroadcastControl({ region, operations = false }: { region: AdminRegion; operations?: boolean }) {
  const [setting, setSetting] = useState<Setting>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const endpoint = '/api/admin/donor-broadcast?region=' + region + (operations ? '&view=operations' : '');
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Could not load Emergency Donor SMS settings.');
      setSetting((await response.json()).data);
    }).catch(error => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, [endpoint]);

  async function toggle() {
    if (!setting || busy) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(endpoint, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !setting.enabled }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not save this switch.');
      setSetting(body.data); setMessage('Switch saved.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save this switch.'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-2xl border p-5">
    <h2 className="text-xl font-semibold">Emergency Donor SMS</h2>
    <p>{ADMIN_REGIONS[region].label} · {setting?.mode ?? 'Loading'}</p>
    <AdminSwitchHelp label="Emergency Donor SMS" control={<button type="button" role="switch" aria-label="Enable Emergency Donor SMS"
      aria-checked={setting?.enabled ?? false} disabled={!setting || busy} className="admin-action disabled:opacity-50"
      onClick={() => void toggle()}>{setting?.enabled ? 'Enabled' : 'Disabled'}</button>}>
      <p>{region === 'global' ? 'Controls entry through the global discovery modal. The selected country must also be enabled.' :
        region === 'bangladesh' ? 'Enables the Bangladesh composer and test queue. Live merchant checkout and SMS require a production integration.' :
          'Enables the English composer preview for this country.'} Turning it off stops pending requests within this scope. Account history remains available.</p>
    </AdminSwitchHelp>
    {message && <p role="status">{message}</p>}
    {operations && setting && <div>
      <h3 className="font-semibold">Broadcast activity · test environment</h3>
      {setting.orders.length ? <ul className="space-y-2">{setting.orders.map(order => <li key={order.id}>
        {order.region} · {new Date(order.created_at).toLocaleString()} · {order.status.toLowerCase()} · {order.simulated_count}/{order.coverage} simulated
      </li>)}</ul> : <p>No queued or completed test requests in this scope.</p>}
      {region === 'global' && <details><summary>Archived hospital-pilot requests</summary>
        {setting.legacy.length ? <ul>{setting.legacy.map(row => <li key={row.id}>
          {row.Branch.name} · {new Date(row.created_at).toLocaleString()} · {row.status.toLowerCase()} · {row.id}
        </li>)}</ul> : <p>No archived pilot records.</p>}
      </details>}
      {region === 'bangladesh' && <details className="mt-3"><summary>Review the three Bangladesh templates</summary>
        {BROADCAST_TEMPLATES.map(template => {
          const message = broadcastMessage(region, template, 'O+', 'Example Hospital, Dhaka', '+8801700000000');
          return <div className="mt-3" key={template}>
            <h4>{BROADCAST_TEMPLATE_LABELS[template]} · {broadcastSegments(message)} estimated segments</h4>
            <p lang="bn">{message}</p>
          </div>;
        })}
      </details>}
    </div>}
  </section>;
}
