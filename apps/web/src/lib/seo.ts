import type { SalonInfo, SocialLink } from '@/data/salon-info';
import type { Service } from '@/data/services';

export const SITE_NAME = 'TIEN SALON';
export const DEFAULT_PRODUCTION_URL = 'https://tiensalon.my.id';
export const DEFAULT_OG_IMAGE = '/images/og-tien-salon.png';

const DAY_ORDER = ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu'] as const;

const DAY_MAP: Record<string, string> = {
  senin: 'Monday',
  selasa: 'Tuesday',
  rabu: 'Wednesday',
  kamis: 'Thursday',
  jumat: 'Friday',
  "jum'at": 'Friday',
  sabtu: 'Saturday',
  minggu: 'Sunday',
  ahad: 'Sunday',
};

const GENERIC_SOCIAL_HOSTS = new Set([
  'instagram.com',
  'facebook.com',
  'tiktok.com',
  'youtube.com',
  'x.com',
  'twitter.com',
]);

export function getSiteUrl(): string {
  const raw = (process.env.PUBLIC_APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? '').trim();
  const normalized = raw.replace(/\/+$/, '');
  if (!normalized) {
    return DEFAULT_PRODUCTION_URL;
  }
  if (
    process.env.NODE_ENV === 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)
  ) {
    return DEFAULT_PRODUCTION_URL;
  }
  return normalized;
}

export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${getSiteUrl()}${cleanPath}`;
}

/** What people type into Google for each catalog category. Unknown categories use their own name. */
const SEARCH_TERMS: Record<string, string> = {
  haircut: 'Potong Rambut',
  smoothing: 'Smoothing Rambut',
  'hair coloring': 'Cat Rambut',
  'hair treatment': 'Perawatan Rambut',
  'scalp care': 'Perawatan Kulit Kepala',
  'hair styling': 'Blow & Styling Rambut',
  perming: 'Keriting Rambut',
};

export function serviceSearchTerm(category: string): string {
  return SEARCH_TERMS[category.trim().toLowerCase()] ?? category.trim();
}

export function buildServiceTitle(service: Service): string {
  return `${service.name}, ${serviceSearchTerm(service.category)} di Rajapolah`;
}

export function buildServiceDescription(service: Service): string {
  const price = new Intl.NumberFormat('id-ID').format(service.discountPrice ?? service.price);
  const facts = `${service.name} di TIEN SALON Rajapolah, Tasikmalaya: Rp${price}, sekitar ${service.durationMinutes} menit.`;
  return trimMetaDescription(`${facts} ${service.shortDescription || service.description}`, 155);
}

/** Lists only what the salon offers right now, so deleted services never stay in the snippet. */
export function buildCatalogDescription(services: ReadonlyArray<Service>): string {
  const terms = [
    ...new Set(services.map((item) => serviceSearchTerm(item.category).toLowerCase())),
  ];
  const offer = terms.length > 0 ? `: ${terms.join(', ')}` : '';
  return trimMetaDescription(
    `Harga dan durasi layanan salon rambut di Rajapolah, Tasikmalaya${offer}.`,
    155,
  );
}

export function trimMetaDescription(text: string, maxLength = 135): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  const sliced = normalized.slice(0, Math.max(1, maxLength - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const candidate = lastSpace >= Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${candidate.replace(/[.,;:!?-]+$/, '').trimEnd()}…`;
}

export function parseGeoFromEmbedUrl(
  mapEmbedUrl?: string,
): { latitude: number; longitude: number } | undefined {
  if (!mapEmbedUrl) {
    return undefined;
  }
  const match = /[?&](?:q|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(mapEmbedUrl);
  if (!match) {
    return undefined;
  }
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return undefined;
  }
  return { latitude, longitude };
}

function expandIndonesianDays(daysLabel: string): string[] {
  const clean = daysLabel
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, '-')
    .trim();
  if (clean === 'setiap hari') {
    return DAY_ORDER.map((day) => DAY_MAP[day]);
  }
  const mapped: string[] = [];
  const pushDay = (day: string) => {
    if (!mapped.includes(day)) {
      mapped.push(day);
    }
  };

  for (const segment of clean.split(/(?:[,;&]+|\bdan\b)/)) {
    const part = segment.trim();
    if (!part) {
      continue;
    }
    const rangeParts = part.split(/\s*-\s*/);
    if (rangeParts.length === 2) {
      const startKey = rangeParts[0].replace(/'/g, '').trim();
      const endKey = rangeParts[1].replace(/'/g, '').trim();
      const startIdx = DAY_ORDER.indexOf(startKey as (typeof DAY_ORDER)[number]);
      const endIdx = DAY_ORDER.indexOf(endKey as (typeof DAY_ORDER)[number]);
      if (startIdx !== -1 && endIdx !== -1 && startIdx <= endIdx) {
        for (const d of DAY_ORDER.slice(startIdx, endIdx + 1)) {
          pushDay(DAY_MAP[d]);
        }
        continue;
      }
    }
    for (const token of part.split(/\s+/).filter(Boolean)) {
      const schemaDay = DAY_MAP[token];
      if (schemaDay) {
        pushDay(schemaDay);
      }
    }
  }
  return mapped;
}

export function parseOpeningHours(items: SalonInfo['operatingHours']): Array<{
  '@type': 'OpeningHoursSpecification';
  dayOfWeek: string[];
  opens: string;
  closes: string;
}> {
  const specs: Array<{
    '@type': 'OpeningHoursSpecification';
    dayOfWeek: string[];
    opens: string;
    closes: string;
  }> = [];

  for (const item of items) {
    const dayOfWeek = expandIndonesianDays(item.days);
    const timeMatch = /(\d{1,2})[.:](\d{2})\s*[-–]\s*(\d{1,2})[.:](\d{2})/.exec(item.hours);
    if (dayOfWeek.length === 0 || !timeMatch) {
      continue;
    }
    const opens = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
    const closes = `${timeMatch[3].padStart(2, '0')}:${timeMatch[4]}`;
    specs.push({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek,
      opens,
      closes,
    });
  }

  return specs;
}

export function filterValidSameAs(links: ReadonlyArray<SocialLink>): string[] {
  const result: string[] = [];
  for (const item of links) {
    if (item.isActive === false || !item.url) {
      continue;
    }
    try {
      const parsed = new URL(item.url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        continue;
      }
      const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
      if (host === 'wa.me' || host === 'api.whatsapp.com') {
        continue;
      }
      const pathIsEmpty = parsed.pathname === '/' || parsed.pathname === '';
      if (GENERIC_SOCIAL_HOSTS.has(host) && pathIsEmpty && !parsed.search && !parsed.hash) {
        continue;
      }
      result.push(item.url);
    } catch {
      // Ignore malformed URLs from dynamic CMS settings.
    }
  }
  return result;
}

export function buildHairSalonJsonLd(
  salonInfo: SalonInfo,
  services?: ReadonlyArray<Service>,
): Record<string, unknown> {
  const geo = parseGeoFromEmbedUrl(salonInfo.mapEmbedUrl);
  const openingHoursSpecification = parseOpeningHours(salonInfo.operatingHours);
  const sameAs = filterValidSameAs(salonInfo.socialLinks);

  const postalCode = /\b(\d{5})\b/.exec(salonInfo.address ?? '')?.[1] ?? '46155';

  return {
    '@type': 'HairSalon',
    '@id': absoluteUrl('/#hairsalon'),
    name: salonInfo.name || SITE_NAME,
    url: absoluteUrl('/'),
    description:
      salonInfo.tagline ||
      'Layanan perawatan rambut profesional, konsultasi profil rambut AI, dan reservasi online TIEN SALON.',
    image: absoluteUrl(DEFAULT_OG_IMAGE),
    logo: absoluteUrl('/icons/icon-512.png'),
    ...(salonInfo.phone
      ? { telephone: `+${salonInfo.phone.replace(/\D/g, '').replace(/^0/, '62')}` }
      : {}),
    ...(salonInfo.email ? { email: salonInfo.email } : {}),
    ...(salonInfo.address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: salonInfo.address.split(',')[0].trim(),
            addressLocality: 'Rajapolah, Kabupaten Tasikmalaya',
            addressRegion: 'Jawa Barat',
            postalCode,
            addressCountry: 'ID',
          },
        }
      : {}),
    ...(geo
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: geo.latitude,
            longitude: geo.longitude,
          },
        }
      : {}),
    ...(salonInfo.mapUrl ? { hasMap: salonInfo.mapUrl } : {}),
    areaServed: [
      { '@type': 'AdministrativeArea', name: 'Rajapolah' },
      { '@type': 'City', name: 'Tasikmalaya' },
      { '@type': 'AdministrativeArea', name: 'Jawa Barat' },
    ],
    ...(openingHoursSpecification.length > 0 ? { openingHoursSpecification } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(services && services.length > 0
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: `Katalog Layanan ${salonInfo.name || SITE_NAME}`,
            itemListElement: services.map((service) => ({
              '@type': 'Offer',
              url: absoluteUrl(`/services/${service.slug}`),
              price: service.discountPrice ?? service.price,
              priceCurrency: 'IDR',
              itemOffered: {
                '@type': 'Service',
                name: service.name,
                description: service.shortDescription || service.description,
                serviceType: service.category,
                url: absoluteUrl(`/services/${service.slug}`),
              },
            })),
          },
        }
      : {}),
  };
}

export function buildWebSiteJsonLd(): Record<string, unknown> {
  return {
    '@type': 'WebSite',
    '@id': absoluteUrl('/#website'),
    name: SITE_NAME,
    url: absoluteUrl('/'),
    inLanguage: 'id-ID',
    publisher: {
      '@id': absoluteUrl('/#hairsalon'),
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: ReadonlyArray<{ name: string; path: string }>,
): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function buildServiceJsonLd(service: Service): Record<string, unknown> {
  const serviceUrl = absoluteUrl(`/services/${service.slug}`);
  return {
    '@type': 'Service',
    '@id': `${serviceUrl}#service`,
    name: service.name,
    description: service.description || service.shortDescription,
    serviceType: service.category,
    url: serviceUrl,
    ...(service.image ? { image: absoluteUrl(service.image) } : {}),
    provider: {
      '@id': absoluteUrl('/#hairsalon'),
    },
    offers: {
      '@type': 'Offer',
      price: service.discountPrice ?? service.price,
      priceCurrency: 'IDR',
      url: serviceUrl,
    },
  };
}
