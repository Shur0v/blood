import type { Metadata } from 'next';
import {HomePageExperience as HomeExperience} from '@/src/components/HomePageExperience';
import DonorLocationDirectory from '@/src/components/DonorLocationDirectory';

import {getHomepageContent} from '@/src/backend/services/homepageContent';

// The modal directory must reflect current database entries, not a build-time snapshot.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Find Blood Donors by City & Blood Group',
  description: 'Search volunteer blood donor listings by location and blood group. Check contact preferences and confirm availability directly with donors.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Find Blood Donors by City & Blood Group | BloodNet',
    description: 'Search volunteer blood donor listings by location and blood group. Check contact preferences and confirm availability directly with donors.',
    url: '/',
    type: 'website',
    images: ['/opengraph-image'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Find Blood Donors by City & Blood Group | BloodNet',
    description: 'Search volunteer blood donor listings by location and blood group. Check contact preferences and confirm availability directly with donors.',
    images: ['/opengraph-image'],
  },
};

export default async function HomePage() {
  return <HomeExperience homepageContent={await getHomepageContent()} locationDirectory={<DonorLocationDirectory limit={24}/>}/>;
}
