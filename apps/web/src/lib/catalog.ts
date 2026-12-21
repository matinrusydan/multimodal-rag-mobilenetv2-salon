import type { Service as ApiService } from '@rag-salon/shared-types';

import {
  type Service,
  getServiceBySlug as getLocalServiceBySlug,
  services as localServices,
} from '@/data/services';
import { backendRequest, getBackendUrl } from '@/lib/backend';

const PALETTE = ['#B3A8C9', '#A3B899', '#C9B3A8', '#B5838D', '#A2B9BC', '#E8B4B8'];

const localBySlug = new Map(localServices.map((service) => [service.slug, service]));

function toLocalService(api: ApiService, index: number): Service {
  const local = localBySlug.get(api.slug);
  return {
    id: String(api.id),
    slug: api.slug,
    name: api.name,
    shortDescription: local?.shortDescription ?? api.description ?? api.name,
    description: api.description ?? local?.description ?? '',
    image: api.image ?? local?.image ?? '/images/services/creambath.png',
    price: api.price,
    discountPrice:
      local?.discountPrice !== undefined && local.discountPrice < api.price
        ? local.discountPrice
        : undefined,
    durationMinutes: api.durationMin ?? local?.durationMinutes ?? 60,
    isFeatured: local?.isFeatured ?? false,
    benefits: local?.benefits ?? [],
    category: api.category ?? local?.category ?? 'Layanan',
    color: local?.color ?? PALETTE[index % PALETTE.length],
  };
}

export async function getServices(): Promise<Service[]> {
  try {
    const list = await backendRequest<ApiService[]>('/services');
    if (!Array.isArray(list)) return localServices;
    return list.map(toLocalService);
  } catch {
    return localServices;
  }
}

export async function getPublicCatalog(): Promise<{
  services: Service[];
  categories: string[];
} | null> {
  try {
    const [items, categories] = await Promise.all([
      backendRequest<ApiService[]>('/services', { timeoutMs: 10000 }),
      backendRequest<{ name: string }[]>('/services/catalog/categories', { timeoutMs: 10000 }),
    ]);
    return { services: items.map(toLocalService), categories: categories.map((item) => item.name) };
  } catch {
    return null;
  }
}

export async function getServicesForSitemap(): Promise<Service[]> {
  try {
    const res = await fetch(`${getBackendUrl()}/api/services`, {
      headers: { accept: 'application/json' },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      return localServices;
    }
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      data?: ApiService[];
    } | null;
    const list = body?.data;
    if (!Array.isArray(list) || list.length === 0) {
      return localServices;
    }
    return list.map(toLocalService);
  } catch {
    return localServices;
  }
}

export async function getServiceBySlug(slug: string): Promise<Service | undefined> {
  const list = await getServices();
  return list.find((service) => service.slug === slug) ?? getLocalServiceBySlug(slug);
}
