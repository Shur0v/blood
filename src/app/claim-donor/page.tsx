import type { Metadata } from 'next';
import { CampaignClaimForm } from '@/src/components/campaign/CampaignClaimForm';

export const metadata: Metadata = { title: 'Claim your donor profile | BloodNet', robots: { index: false, follow: false } };

export default function ClaimDonorPage() {
  return <CampaignClaimForm />;
}
