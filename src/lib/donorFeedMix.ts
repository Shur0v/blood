import { distanceScore, type OrderingContext } from './donorOrdering';

const WINDOW_SIZE = 48;
const MAX_LOOKAHEAD = 24;
const MIX_AFTER_SAME_GROUP = 4;
const MIN_PROMOTION_GAP = 14;
const DISTANCE_BAND_KM = 5;
const EARTH_RADIUS_KM = 6371;

// A page may span two windows. Read both in full so the order does not depend
// on a request's page size or which page revealed a window first.
export function donorFeedWindow(offset: number, limit: number, mix: boolean) {
  const skip = mix ? Math.floor(offset / WINDOW_SIZE) * WINDOW_SIZE : offset;
  const end = offset + limit + 1;
  const take = (mix ? Math.ceil(end / WINDOW_SIZE) * WINDOW_SIZE : end) - skip;
  return { skip, take, pageStart: offset - skip };
}

type MixRow = {
  blood_group: string | null;
  location_city: string;
  location_country: string;
  source_type: string;
  is_community: boolean;
  internal_lat?: number;
  internal_lng?: number;
};

function groupKey(row: MixRow) {
  const group = row.blood_group?.trim().toUpperCase();
  return !row.is_community && group && /^(A|B|AB|O)[+-]$/.test(group) ? group : null;
}

export function mixDonorFeed<T extends MixRow>(
  rows: readonly T[],
  context: OrderingContext,
  searchRank: (row: T) => number,
): T[] {
  const result: T[] = [];
  for (let start = 0; start < rows.length; start += WINDOW_SIZE) {
    const window = rows.slice(start, start + WINDOW_SIZE).map((row, rank) => {
      const group = groupKey(row);
      const km = distanceScore(context.viewerLat, context.viewerLng, row.internal_lat, row.internal_lng) * EARTH_RADIUS_KM;
      const band = Number.isFinite(km) ? Math.floor(km / DISTANCE_BAND_KM) : 'unknown';
      const tier = group ? JSON.stringify([
        searchRank(row), row.location_country.trim().toLowerCase(),
        row.location_city.trim().toLowerCase(), row.source_type, band,
      ]) : null;
      return { row, rank, group, tier };
    });

    // Mix only consecutive donors in the same tier. Community listings and
    // changes in search, location or source priority stay in their ranked slots.
    let first = 0;
    while (first < window.length) {
      const tier = window[first].tier;
      let end = first + 1;
      while (tier && end < window.length && window[end].tier === tier) end++;

      const pending = window.slice(first, end);
      let lastGroup: string | null = null;
      let run = 0;
      let nextMixAt = first;
      for (let position = first; position < end; position++) {
        let nextIndex = 0;
        if (position >= nextMixAt && run >= MIX_AFTER_SAME_GROUP && pending[0].group === lastGroup) {
          const alternate = pending.findIndex(candidate =>
            candidate.group !== lastGroup && candidate.rank <= position + MAX_LOOKAHEAD,
          );
          if (alternate > 0) {
            nextIndex = alternate;
            // Leave room for more variety on later pages when alternatives are sparse.
            nextMixAt = position + MIN_PROMOTION_GAP;
          }
        }
        const [next] = pending.splice(nextIndex, 1);
        result.push(next.row);
        run = next.group === lastGroup ? run + 1 : 1;
        lastGroup = next.group;
      }
      first = end;
    }
  }
  return result;
}
