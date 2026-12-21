import type { Metadata } from 'next';

import { JsonLd } from '@/components/seo/json-ld';
import { ServiceGrid } from '@/components/services/service-grid';
import { Section } from '@/components/ui/section';
import { getServices } from '@/lib/catalog';
import { DEFAULT_OG_IMAGE, absoluteUrl, buildBreadcrumbJsonLd } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Layanan Salon Rambut Rajapolah, Tasikmalaya',
  description:
    'Daftar layanan salon rambut TIEN SALON Rajapolah, Tasikmalaya: hair spa, potong rambut, smoothing keratin, coloring, & scalp detox.',
  alternates: {
    canonical: '/services',
  },
  openGraph: {
    title: 'Layanan Salon Rambut Rajapolah, Tasikmalaya | TIEN SALON',
    description:
      'Daftar layanan salon rambut TIEN SALON Rajapolah, Tasikmalaya: hair spa, potong rambut, smoothing keratin, coloring, & scalp detox.',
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

export const dynamic = 'force-dynamic';

export default async function ServicesPage() {
  const services = await getServices();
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
      <Section
        eyebrow="Katalog layanan"
        title="Pilih ritual rambut sesuai kebutuhanmu"
        titleAs="h1"
        description="Temukan rangkaian perawatan rambut lengkap dengan informasi durasi, manfaat, dan tarif transparan."
      >
        <ServiceGrid services={services} />
      </Section>
    </>
  );
}
