import Link from 'next/link';
import { ADMIN_REGIONS, type AdminRegion } from '@/src/lib/adminRegions';

export default function AdminRegionNav({ region, path }: { region: AdminRegion; path: string }) {
  return <nav aria-label="Dashboard region" className="flex flex-wrap gap-2">
    {(Object.keys(ADMIN_REGIONS) as AdminRegion[]).map(key => (
      <Link key={key} href={path + '?region=' + key} aria-current={region === key ? 'page' : undefined}
        className={`admin-action ${region === key ? '!border-rose-600 !text-rose-700 dark:!text-rose-300' : ''}`}>
        {ADMIN_REGIONS[key].label}
      </Link>
    ))}
  </nav>;
}
