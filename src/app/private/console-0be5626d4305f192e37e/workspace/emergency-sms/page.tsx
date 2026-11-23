import DonorBroadcastControl from '@/src/components/DonorBroadcastControl';
import Link from 'next/link';
import { ADMIN_WORKSPACE } from '@/src/lib/adminNotifications';

export default function EmergencySmsAdminPage() {
  return <main className="space-y-4">
    <h1 className="text-3xl font-semibold">BloodNet broadcast operations</h1>
    <p>Review test dispatch activity. Pending requests can be stopped by disabling their scope.</p>
    <Link className="underline" href={ADMIN_WORKSPACE + '/live-site-controls?region=bangladesh'}>Open regional SMS switches</Link>
    <DonorBroadcastControl region="global" operations />
    <DonorBroadcastControl region="bangladesh" operations />
  </main>;
}
