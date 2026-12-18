export const categories = [
  'Dengue and mosquitoes',
  'Public health',
  'Water and sanitation',
  'Flooding',
  'Environmental hazard',
  'Radiation concern',
  'Healthcare access',
  'Emergency disruption',
  'Medicine availability',
  'Other',
];
export const transitions: Record<string, string[]> = {
  Pending: ['Reviewing'],
  Reviewing: ['Information requested', 'Accepted', 'Duplicate', 'Rejected'],
  'Information requested': ['Reviewing'],
  Accepted: ['Referred'],
  Referred: ['Confirmed', 'Resolved'],
  Confirmed: ['Resolved'],
  Resolved: ['Archived'],
  Duplicate: [],
  Rejected: [],
  Archived: [],
};
export function trend(current: number, previous: number, accounts: number) {
  return {
    change: current - previous,
    percent: previous ? Math.round((100 * (current - previous)) / previous) : null,
    flag: accounts >= 10 && current - previous >= 5 && (!previous || current >= previous * 1.5),
  };
}
export type Cell = {
  area: string;
  category: string;
  state: string;
  count: number;
  previous: number | null;
  accounts: number;
  flag: boolean;
};
