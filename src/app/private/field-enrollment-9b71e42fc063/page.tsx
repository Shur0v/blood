import type { Metadata } from 'next';
import { CampaignWorkspace } from '@/src/components/campaign/CampaignWorkspace';

export const metadata: Metadata = {
  title: 'Campaign enrollment | BloodNet',
  robots: { index: false, follow: false },
};

export default function CampaignEnrollmentPage() {
  return <CampaignWorkspace />;
}
