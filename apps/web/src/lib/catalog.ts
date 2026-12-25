import type { Service as ApiService } from '@rag-salon/shared-types';

import type { Service } from '@/data/services';
import { backendRequest } from '@/lib/backend';
import { cache } from 'react';

const PALETTE = ['#E8B4B8', '#A3B899', '#C9B3A8', '#B3A8C9', '#A2B9BC', '#B5838D'];

/** Everything shown comes from the database, so the admin form is the only place to edit it. */
function toService(api: ApiService, index: number): Service {
  return {
    id: String(api.id),
    slug: api.slug,
    name: api.name,
    shortDescription: api.description || api.name,
    description: api.description,
    image: api.image ?? '/images/services/creambath.png',
    price: api.price,
    durationMinutes: api.durationMin,
    isFeatured: api.isFeatured ?? false,
    benefits: api.benefits ?? [],
    category: api.category ?? 'Layanan',
    color: PALETTE[index % PALETTE.length],
  };
}

export async function getServices(): Promise<Service[]> {
  try {
    return (await backendRequest<ApiService[]>('/services')).map(toService);
  } catch {
    return [];
  }
}

/** Rows as the booking form needs them. Undefined on an outage, so the browser can try again. */
export async function getBookingCatalog(): Promise<ApiService[] | undefined> {
  try {
    return await backendRequest<ApiService[]>('/services', { timeoutMs: 10000 });
  } catch {
    return undefined;
  }
}

type PublicCatalog = { services: Service[]; categories: string[] };

/** Cached per request, so the page and its metadata share one call. */
export const getPublicCatalog = cache(async (): Promise<PublicCatalog | null> => {
  try {
    const [items, categories] = await Promise.all([
      backendRequest<ApiService[]>('/services', { timeoutMs: 10000 }),
      backendRequest<{ name: string }[]>('/services/catalog/categories', { timeoutMs: 10000 }),
    ]);
    return { services: items.map(toService), categories: categories.map((item) => item.name) };
  } catch {
    return null;
  }
});

/** Undefined only when the service does not exist. An outage throws, so it is not shown as a 404. */
export async function getServiceBySlug(slug: string): Promise<Service | undefined> {
  const list = await backendRequest<ApiService[]>('/services');
  return list.map(toService).find((service) => service.slug === slug);
}
