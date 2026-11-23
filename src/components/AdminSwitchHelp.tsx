'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { platformSwitches } from '@/src/lib/platformSwitches';

export function PlatformSwitchHelp({ name }: { name: string }) {
  const item = platformSwitches.find(entry => entry.id === name);
  if (!item) return null;
  return <dl className="grid gap-2">
    <div><dt className="font-semibold">Scope</dt><dd>{item.scope}</dd></div>
    <div><dt className="font-semibold">Effect</dt><dd>{item.effect}</dd></div>
    <div><dt className="font-semibold">Save</dt><dd>{item.save}</dd></div>
    <div><dt className="font-semibold">Requirements</dt><dd>{item.prerequisite}</dd></div>
    <div><dt className="font-semibold">Undo</dt><dd>{item.reverse}</dd></div>
  </dl>;
}

export function AdminSwitchHelp({ label, children, control }: { label: string; children: ReactNode; control?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();
  const cancel = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => cancel, []);
  return <div className="relative flex flex-wrap items-center gap-2"
    onPointerEnter={event => {
      if (event.pointerType === 'touch') return;
      cancel();
      timer.current = setTimeout(() => setOpen(true), 3000);
    }}
    onPointerLeave={() => { cancel(); setOpen(false); }}
    onKeyDown={event => { if (event.key === 'Escape') { cancel(); setOpen(false); } }}>
    {control}
    <button type="button" aria-label={`Help for ${label}`} aria-expanded={open} aria-controls={id}
      className="rounded border px-2 py-1 focus-visible:outline-2" onClick={() => { cancel(); setOpen(!open); }}>ⓘ</button>
    {open && <div id={id} className="absolute left-0 top-full z-30 w-80 max-w-[80vw] rounded-xl border bg-white p-4 text-sm text-slate-900 shadow-xl dark:bg-slate-900 dark:text-slate-100">
      {children}
    </div>}
  </div>;
}
