export type ContactNotice = 'waiting' | 'limited' | null;

export default function DonationNotice({ notice }: { notice?: ContactNotice }) {
  if (!notice) return null;
  return (
    <span className="block text-xs font-semibold leading-5 text-amber-900" lang="bn">
      {notice === 'waiting' ? 'রক্তদানের সময় হয়নি' : 'আগে যোগাযোগ করে সময় নিশ্চিত করুন'}
    </span>
  );
}
