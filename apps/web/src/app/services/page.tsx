import type { Metadata } from 'next';

import { JsonLd } from '@/components/seo/json-ld';
import { ServiceGrid } from '@/components/services/service-grid';
import Link from 'next/link';
import './catalog.css';
import { getPublicCatalog } from '@/lib/catalog';
import {
  DEFAULT_OG_IMAGE,
  absoluteUrl,
  buildBreadcrumbJsonLd,
  buildCatalogDescription,
} from '@/lib/seo';

const TITLE = 'Harga Layanan Salon Rambut di Rajapolah, Tasikmalaya';

export async function generateMetadata(): Promise<Metadata> {
  const description = buildCatalogDescription((await getPublicCatalog())?.services ?? []);
  return {
    title: TITLE,
    description,
    alternates: { canonical: '/services' },
    openGraph: {
      title: `${TITLE} | TIEN SALON`,
      description,
      url: '/services',
      images: [
        {
          url: DEFAULT_OG_IMAGE,
          width: 1200,
          height: 630,
          alt: 'Katalog Layanan Rambut TIEN SALON',
        },
      ],
    },
  };
}

export const dynamic = 'force-dynamic';

export default async function ServicesPage() {
  const catalog = await getPublicCatalog();
  const services = catalog?.services ?? [];
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'CollectionPage',
              '@id': absoluteUrl('/services#webpage'),
              name: 'Katalog Layanan Rambut | TIEN SALON',
              url: absoluteUrl('/services'),
              description:
                'Daftar layanan perawatan rambut TIEN SALON lengkap dengan informasi durasi, manfaat, dan tarif.',
              mainEntity: {
                '@type': 'ItemList',
                itemListElement: services.map((service, index) => ({
                  '@type': 'ListItem',
                  position: index + 1,
                  name: service.name,
                  url: absoluteUrl(`/services/${service.slug}`),
                })),
              },
            },
            buildBreadcrumbJsonLd([
              { name: 'Beranda', path: '/' },
              { name: 'Layanan', path: '/services' },
            ]),
          ],
        }}
      />
      <section className="salon-catalog">
        <div className="catalog-hero">
          <div className="site-container">
            <h1>
              Layanan <em>rambut</em>
            </h1>
            <p>
              Cek harga dan durasi tiap perawatan di TIEN SALON Rajapolah, Tasikmalaya, sebelum
              memilih jadwal.
            </p>
            <Link href="/consult">Konsultasi rambut →</Link>
          </div>
        </div>
        {catalog ? (
          <ServiceGrid services={services} categories={catalog.categories} />
        ) : (
          <div className="site-container catalog-empty" role="alert">
            Katalog belum bisa dimuat. <a href="/services">Coba lagi</a>
          </div>
        )}
      </section>
    </>
  );
}
