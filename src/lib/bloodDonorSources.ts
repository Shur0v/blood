export const BLOOD_DONOR_SOURCES = {
  REGISTERED: {
    label: 'Registered donor',
    description: 'A donor with a BloodNet account. This includes donors who complete registration by claiming an existing directory record.',
  },
  MANUAL: {
    label: 'Individual directory record',
    description: 'An individual donor record entered by BloodNet staff, including through bulk uploads. It becomes a registered donor account after the donor completes account verification.',
  },
  COMMUNITY: {
    label: 'Community listing',
    description: 'An organization or community contact. Community listings have their own count and are excluded from active individual donor totals.',
  },
} as const;
