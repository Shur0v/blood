'use client';
import { useEffect, useRef, useState } from 'react';

import type { Map as BaseMap, ExpressionSpecification } from 'maplibre-gl';
export default function AreaMap({
  counts,
  select,
  bn = false,
  lite = false,
}: {
  counts: Record<string, number>;
  select: (area: string) => void;
  bn?: boolean;
  lite?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null),
    map = useRef<BaseMap | null>(null),
    handler = useRef(select);
  handler.current = select;
  const [ready, set] = useState(false),
    [failed, fail] = useState(false);
  const [shapes, paths] = useState<string[][]>([]);
  const fallback = failed || lite;
  useEffect(() => {
    if (!fallback || shapes.length) return;
    const ctrl = new AbortController();
    fetch('/exhibition/areas.json', { signal: ctrl.signal })
      .then((r) => r.json())
      .then((data) => paths(data))
      .catch(() => {});
    return () => ctrl.abort();
  }, [fallback, shapes.length]);
  useEffect(() => {
    if (fallback) return;
    let disposed = false;
    import('maplibre-gl')
      .then(({ Map, NavigationControl, setWorkerUrl }) => {
        if (disposed) return;
        setWorkerUrl(new URL('/exhibition/map-worker.js', location.origin).href);
        const m = new Map({
          attributionControl: false,
          container: root.current!,
          style: {
            version: 8,
            sources: { regions: { type: 'geojson', data: '/bd-2023.geojson' } },
            layers: [
              {
                id: 'regions',
                source: 'regions',
                type: 'fill',
                paint: { 'fill-color': '#d8dee4', 'fill-outline-color': 'white' },
              },
            ],
          },
          bounds: [
            [88, 20.5],
            [92.8, 26.7],
          ],
          fitBoundsOptions: { padding: 8 },
          scrollZoom: false,
        });
        map.current = m;
        m.addControl(new NavigationControl({ showCompass: false }));
        m.on('load', () => set(true));
        m.on('error', () => fail(true));
        m.on('click', 'regions', (e) => {
          const id = e.features?.[0]?.properties.adm3_pcode;
          if (id) handler.current(id);
        });
      })
      .catch(() => fail(true));
    return () => {
      disposed = true;
      map.current?.remove();
      map.current = null;
      set(false);
    };
  }, [fallback]);
  useEffect(() => {
    if (!ready || !map.current) return;
    const pairs = Object.entries(counts).flatMap(([id, n]) => [id, n]);
    const count = pairs.length ? ['match', ['get', 'adm3_pcode'], ...pairs, 0] : 0;
    map.current.setPaintProperty('regions', 'fill-color', [
      'step',
      count,
      '#d8dee4',
      1,
      '#3d8cde',
      10,
      '#e6b340',
      20,
      '#ee782f',
      40,
      '#c12839',
    ] as ExpressionSpecification);
  }, [ready, counts]);
  return (
    <>
      {fallback ? (
        shapes.length ? (
          <svg
            className="bn-map"
            viewBox="0 0 450 625"
            aria-label={bn ? 'বাংলাদেশের মানচিত্র' : 'Bangladesh map'}
          >
            {shapes.map(([id, name, path]) => {
              const n = counts[id] ?? 0;
              return (
                <path
                  key={id}
                  d={path}
                  fillRule="evenodd"
                  stroke="white"
                  strokeWidth=".7"
                  style={{ cursor: 'pointer' }}
                  fill={
                    n >= 40
                      ? '#c12839'
                      : n >= 20
                        ? '#ee782f'
                        : n >= 10
                          ? '#e6b340'
                          : n
                            ? '#3d8cde'
                            : '#d8dee4'
                  }
                  onClick={() => select(id)}
                >
                  <title>
                    {name} · {n || '—'}
                  </title>
                </path>
              );
            })}
          </svg>
        ) : (
          <p>{bn ? 'নিচের তালিকা দেখুন' : 'Use the table for area totals.'}</p>
        )
      ) : (
        <div ref={root} className="bn-map" />
      )}
      <small>
        {bn
          ? 'প্রতিবেদন • ধূসর অপ্রকাশিত • নীল ১+ • হলুদ ১০+ • কমলা ২০+ • লাল ৪০+'
          : 'Reports · Grey unavailable · Blue 1+ · Amber 10+ · Orange 20+ · Red 40+'}
      </small>
      <a
        style={{ fontSize: 11, display: 'block' }}
        href="https://data.humdata.org/dataset/cod-ab-bgd"
        target="_blank"
        rel="noreferrer"
      >
        BBS / OCHA via HDX · CC BY-IGO · {bn ? '২০২৩ সালের সরলীকৃত সীমানা' : 'simplified 2023 boundaries'}
      </a>
    </>
  );
}
