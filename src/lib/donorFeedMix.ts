type MixRow = {
  blood_group: string | null;
  location_city: string;
  location_country: string;
  is_community: boolean;
};

function groupOf(row: MixRow) {
  const group = row.blood_group?.trim().toUpperCase();
  return !row.is_community && group && /^(A|B|AB|O)[+-]$/.test(group) ? group : null;
}

function phase(seed: string, group: string) {
  let value = 2166136261;
  for (const character of `${seed}:${group}`) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  return 0.25 + (value >>> 0) / 0x100000000 / 2;
}

type GroupQueue<T> = { group: string; rows: T[]; used: number; phase: number };

// Keep the most relevant card as an anchor and keep each group's original
// order. Serving queues in proportion to inventory spreads out rare groups
// instead of consuming them all on the first few pages.
function interleave<T>(queues: GroupQueue<T>[], firstGroup: string) {
  if (queues.length === 1) return queues[0].rows;
  const total = queues.reduce((sum, queue) => sum + queue.rows.length, 0);
  const largest = Math.max(...queues.map((queue) => queue.rows.length));
  // If one group heavily outnumbers all others, distribute the alternatives
  // across the feed rather than leaving an avoidable single-group tail.
  const runLimit = Math.max(3, Math.ceil(largest / (total - largest + 1)));
  const result: T[] = [];
  let last = firstGroup;
  let run = 1;
  const first = queues.find((queue) => queue.group === firstGroup)!;
  result.push(first.rows[first.used++]);
  while (result.length < total) {
    const remaining = queues.filter((queue) => queue.used < queue.rows.length);
    const cutoff = run >= runLimit && remaining.some((queue) => queue.group !== last);
    let next: GroupQueue<T> | undefined;
    let priority = Infinity;
    for (const queue of remaining) {
      if (cutoff && queue.group === last) continue;
      const score = (queue.used + queue.phase) / queue.rows.length;
      if (score < priority) {
        next = queue;
        priority = score;
      }
    }
    if (!next) break;
    result.push(next.rows[next.used++]);
    run = next.group === last ? run + 1 : 1;
    last = next.group;
  }
  return result;
}

export function mixDonorFeed<T extends MixRow>(rows: readonly T[], searchRank: (row: T) => number, seed: string): T[] {
  const cohorts = new Map<string, { positions: number[]; groups: Map<string, GroupQueue<T>>; first: string }>();
  rows.forEach((row, index) => {
    const group = groupOf(row);
    if (!group) return;
    const key = JSON.stringify([searchRank(row), row.location_country.trim().toLowerCase(), row.location_city.trim().toLowerCase()]);
    let cohort = cohorts.get(key);
    if (!cohort) {
      cohort = { positions: [], groups: new Map(), first: group };
      cohorts.set(key, cohort);
    }
    cohort.positions.push(index);
    let queue = cohort.groups.get(group);
    if (!queue) {
      queue = { group, rows: [], used: 0, phase: phase(seed, group) };
      cohort.groups.set(group, queue);
    }
    queue.rows.push(row);
  });

  // Each location and search tier keeps its original slots. A more distant
  // city or a weaker text match cannot jump ahead to supply a missing group.
  const result = [...rows];
  for (const {positions, groups, first} of cohorts.values()) {
    if (groups.size < 2) continue;
    const reordered = interleave([...groups.values()], first);
    positions.forEach((position, index) => { result[position] = reordered[index]; });
  }
  return result;
}
