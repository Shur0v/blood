'use client';

import { useEffect, useState } from 'react';

type Network = {
  individualBloodListings: number;
  communityListings: number;
  activeCountries: number;
  activeCities: number;
  totalListingCount: number;
};

const NETWORK_CHANGED = 'bloodnet:public-network-changed';
let pending: Promise<Network | null> | null = null;

export function refreshPublicNetwork() {
  pending = null;
  window.dispatchEvent(new Event(NETWORK_CHANGED));
}

function loadNetwork() {
  if (pending) return pending;
  const request = fetch('/api/public/platform-stats', { cache: 'no-store' })
    .then(response => response.ok ? response.json() : null)
    .then(body => body?.success ? body.data.publicNetwork as Network : null)
    .catch(() => null)
    .finally(() => { if (pending === request) pending = null; });
  pending = request;
  return request;
}

export default function usePublicNetwork() {
  const [network, setNetwork] = useState<Network | null>(null);

  useEffect(() => {
    const page = window as Window & { __BLOODNET_PUBLIC_STATS__?: Network };
    if (typeof page.__BLOODNET_PUBLIC_STATS__?.totalListingCount === 'number') {
      setNetwork(page.__BLOODNET_PUBLIC_STATS__);
    }
    let current = 0;
    const refresh = () => {
      const revision = ++current;
      void loadNetwork().then(value => {
        if (revision !== current || !value) return;
        page.__BLOODNET_PUBLIC_STATS__ = value;
        setNetwork(value);
      });
    };
    refresh();
    window.addEventListener(NETWORK_CHANGED, refresh);
    return () => {
      current++;
      window.removeEventListener(NETWORK_CHANGED, refresh);
    };
  }, []);

  return network;
}
