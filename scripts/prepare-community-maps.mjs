import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const target = 'public/exhibition';
mkdirSync(target, { recursive: true });
// MapLibre's module worker must be served under the same origin as its map.
copyFileSync(require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs'), target + '/map-worker.js');
// Compact equirectangular fallback for low-data meetings and devices without WebGL.
const { features } = JSON.parse(readFileSync('public/bd-2023.geojson', 'utf8'));
const paths = features.map(({ geometry: g, properties: p }) => {
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  const path = polygons
    .flatMap((polygon) =>
      polygon.map((ring) => {
        const points = ring
          .map(([x, y]) => Math.round((x - 88) * 92) + ',' + Math.round((26.7 - y) * 100))
          .filter((point, i, all) => !i || point !== all[i - 1]);
        return points.length > 2 ? 'M' + points.join(' ') + 'Z' : '';
      }),
    )
    .join('');
  return [p.adm3_pcode, p.adm3_name, path];
});
writeFileSync(target + '/areas.json', JSON.stringify(paths));
