'use client';

import type { Service } from '@rag-salon/shared-types';
import { useEffect, useState } from 'react';

type ServiceLink = Pick<Service, 'id' | 'name' | 'slug'>;

let cache: ServiceLink[] | null = null;

/** Featured services first, for the footer. Read once per visit; empty while loading or offline. */
export function useServiceLinks(count: number): ServiceLink[] {
  const [links, setLinks] = useState<ServiceLink[]>(cache ?? []);

  useEffect(() => {
    if (cache) return;
    let cancelled = false;
    fetch('/api/services', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { data?: Service[] } | null) => {
        if (cancelled || !Array.isArray(body?.data)) return;
        cache = [...body.data].sort((a, b) => Number(!!b.isFeatured) - Number(!!a.isFeatured));
        setLinks(cache);
      })
      .catch(() => {
        /* "Lihat Semua" still leads to the catalog. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return links.slice(0, count);
}
