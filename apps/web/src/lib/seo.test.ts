import { afterEach, describe, expect, it, vi } from 'vitest';

import { salonInfo } from '@/data/salon-info';
import { services } from '@/data/services';
import {
  DEFAULT_PRODUCTION_URL,
  buildCatalogDescription,
  buildHairSalonJsonLd,
  buildServiceDescription,
  buildServiceJsonLd,
  buildServiceTitle,
  filterValidSameAs,
  getSiteUrl,
  parseGeoFromEmbedUrl,
  parseOpeningHours,
  trimMetaDescription,
} from './seo';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('seo helpers', () => {
  it('mengembalikan domain produksi saat env kosong atau localhost pada production', () => {
    vi.stubEnv('PUBLIC_APP_URL', '');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    expect(getSiteUrl()).toBe(DEFAULT_PRODUCTION_URL);

    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PUBLIC_APP_URL', 'http://localhost:3000/');
    expect(getSiteUrl()).toBe(DEFAULT_PRODUCTION_URL);

    vi.stubEnv('PUBLIC_APP_URL', 'https://tiensalon.my.id/');
    expect(getSiteUrl()).toBe('https://tiensalon.my.id');
  });

  it('memangkas meta description di batas kata tanpa terpotong kasar', () => {
    const short = 'Deskripsi singkat';
    expect(trimMetaDescription(short, 135)).toBe(short);

    const long =
      'Perawatan rambut profesional dengan analisis profil rambut otomatis dan layanan penataan rambut yang disesuaikan dengan kebutuhan Anda di studio TIEN SALON.';
    const trimmed = trimMetaDescription(long, 135);
    expect(trimmed.length).toBeLessThanOrEqual(135);
    expect(trimmed.endsWith('…')).toBe(true);
  });

  it('mengekstrak koordinat geo dari mapEmbedUrl Google Maps', () => {
    expect(
      parseGeoFromEmbedUrl(
        'https://www.google.com/maps?q=-7.2257772,108.1898656&z=17&output=embed',
      ),
    ).toEqual({
      latitude: -7.2257772,
      longitude: 108.1898656,
    });
    expect(parseGeoFromEmbedUrl('https://example.com')).toBeUndefined();
  });

  it('mengonversi jam operasional berbahasa Indonesia (termasuk rentang majemuk) ke OpeningHoursSpecification', () => {
    expect(parseOpeningHours(salonInfo.operatingHours)).toEqual([
      expect.objectContaining({ opens: '06:00', closes: '22:00' }),
    ]);
    expect(parseOpeningHours(salonInfo.operatingHours)[0].dayOfWeek).toHaveLength(7);

    const specs = parseOpeningHours([
      { days: 'Senin-Rabu & Jumat-Minggu', hours: '07.00-20.00' },
      { days: 'Kamis', hours: '07.00-18.00' },
    ]);
    expect(specs).toEqual([
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'],
        opens: '07:00',
        closes: '20:00',
      },
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Thursday'],
        opens: '07:00',
        closes: '18:00',
      },
    ]);
  });

  it('menyaring URL profil sosial generik dan hanya menyertakan tautan spesifik aktif', () => {
    const filtered = filterValidSameAs([
      { platform: 'Instagram', url: 'https://instagram.com', icon: 'Instagram', isActive: true },
      {
        platform: 'Instagram',
        url: 'https://instagram.com/tiensalon.id',
        icon: 'Instagram',
        isActive: true,
      },
      {
        platform: 'WhatsApp',
        url: 'https://wa.me/6281321661545',
        icon: 'WhatsApp',
        isActive: true,
      },
      {
        platform: 'Facebook',
        url: 'https://facebook.com/tiensalon',
        icon: 'Facebook',
        isActive: false,
      },
    ]);
    expect(filtered).toEqual(['https://instagram.com/tiensalon.id']);
  });

  it('judul dan deskripsi layanan memuat istilah pencarian, lokasi, dan harga dari database', () => {
    const service = {
      ...services[0],
      name: 'Potong Baru',
      category: 'Haircut',
      price: 40000,
      discountPrice: undefined,
    };
    expect(buildServiceTitle(service)).toBe('Potong Baru, Potong Rambut di Rajapolah');
    expect(buildServiceTitle({ ...service, category: 'Nail Art' })).toContain('Nail Art');
    expect(buildServiceDescription(service)).toContain('Rajapolah, Tasikmalaya: Rp40.000');
    expect(buildCatalogDescription([service, service])).toBe(
      'Harga dan durasi layanan salon rambut di Rajapolah, Tasikmalaya: potong rambut.',
    );
    expect(buildCatalogDescription([])).not.toContain(':');
  });

  it('membangun JSON-LD HairSalon dan Service terverifikasi tanpa aggregateRating palsu', () => {
    const hairSalon = buildHairSalonJsonLd(salonInfo, services);
    expect(hairSalon['@type']).toBe('HairSalon');
    expect(hairSalon.name).toBe('TIEN SALON');
    expect(hairSalon.url).toBe('https://tiensalon.my.id/');
    expect(hairSalon.areaServed).toEqual([
      { '@type': 'AdministrativeArea', name: 'Rajapolah' },
      { '@type': 'City', name: 'Tasikmalaya' },
      { '@type': 'AdministrativeArea', name: 'Jawa Barat' },
    ]);
    expect(hairSalon.address).toMatchObject({
      '@type': 'PostalAddress',
      streetAddress: 'Jl. Raya Rajapolah',
      postalCode: '46155',
      addressCountry: 'ID',
    });
    expect(hairSalon.telephone).toBe('+6281321661545');
    expect(hairSalon.openingHoursSpecification).toHaveLength(1);
    expect(hairSalon.aggregateRating).toBeUndefined();
    expect(hairSalon.review).toBeUndefined();

    const serviceSchema = buildServiceJsonLd(services[0]);
    expect(serviceSchema['@type']).toBe('Service');
    expect(serviceSchema.offers).toMatchObject({
      '@type': 'Offer',
      price: services[0].discountPrice ?? services[0].price,
      priceCurrency: 'IDR',
    });
  });
});
