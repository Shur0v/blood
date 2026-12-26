// Rebuild with node scripts/build-bd-localities.mjs when updating the BBS/OCHA boundary file.
import { readFileSync, writeFileSync } from 'node:fs';
const { features } = JSON.parse(readFileSync('public/bd-2023.geojson', 'utf8'));

// Pick an interior point on the largest polygon, avoiding holes and detached islands.
// This represents an administrative area only. It is never a donor's GPS position.
function interior({ type, coordinates }) {
  const polygons = type === 'Polygon' ? [coordinates] : coordinates;
  const size = ([ring]) => Math.abs(ring.slice(1).reduce((sum,[x,y],i) => sum + ring[i][0]*y - x*ring[i][1], 0));
  const polygon = polygons.sort((a,b) => size(b) - size(a))[0];
  const ys = polygon[0].map(p => p[1]);
  const low = Math.min(...ys), high = Math.max(...ys);
  let best = 0, point;
  for (let i=1; i<20; i++) {
    const y = low + (high-low)*i/20;
    const cuts = [];
    for (const ring of polygon) {
      for (let j=1; j<ring.length; j++) {
        const [ax,ay] = ring[j-1], [bx,by] = ring[j];
        if ((ay > y) !== (by > y)) cuts.push(ax+(y-ay)*(bx-ax)/(by-ay));
      }
    }
    cuts.sort((a,b) => a-b);
    for (let j=1; j<cuts.length; j+=2) {
      const width = cuts[j]-cuts[j-1];
      const score = width * Math.min(i,20-i,6);
      if (score <= best) continue;
      best = score;
      point = [+y.toFixed(5), +((cuts[j]+cuts[j-1])/2).toFixed(5)];
    }
  }
  if (!point) throw new Error('Missing administrative area point');
  return point;
}

const rows = features.map(({properties:p,geometry}) => {
  const [lat,lng] = interior(geometry);
  return { code:p.adm3_pcode, area:p.adm3_name, district:p.adm2_name, division:p.adm1_name, lat, lng };
});
if (new Set(rows.map(row=>row.code)).size !== rows.length) throw new Error('Duplicate area code');
writeFileSync('src/backend/data/bdLocalities.json', '[\n'+rows.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n]\n');
