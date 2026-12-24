import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { JsonLd } from '@/components/seo/json-ld';
import { ServiceDetail } from '@/components/services/service-detail';
import { getServiceBySlug, getServices } from '@/lib/catalog';
import { getSalonInfo } from '@/lib/salon-info';
import {
  DEFAULT_OG_IMAGE,
  buildBreadcrumbJsonLd,
  buildHairSalonJsonLd,
  buildServiceDescription,
  buildServiceJsonLd,
  buildServiceTitle,
} from '@/lib/seo';

type ServiceDetailPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: ServiceDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const service = await getServiceBySlug(slug);

  if (!service) {
    return {
      title: 'Layanan Tidak Ditemukan',
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const title = buildServiceTitle(service);
  const description = buildServiceDescription(service);

  return {
    title,
    description,
    alternates: {
      canonical: `/services/${service.slug}`,
    },
    openGraph: {
      title: `${title} | TIEN SALON`,
      description,
      url: `/services/${service.slug}`,
      images: [
        {
          url: DEFAULT_OG_IMAGE,
          width: 1200,
          height: 630,
          alt: `${service.name} — TIEN SALON`,
        },
      ],
    },
  };
}

export const dynamic = 'force-dynamic';

export default async function ServiceDetailPage({ params }: ServiceDetailPageProps) {
  const { slug } = await params;
  const service = await getServiceBySlug(slug);

  if (!service) {
    notFound();
  }

  const [salonInfo, services] = await Promise.all([getSalonInfo(), getServices()]);
  const others = services.filter((item) => item.slug !== service.slug);

  return (
    <main className="site-section">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            buildHairSalonJsonLd(salonInfo),
            buildServiceJsonLd(service),
            buildBreadcrumbJsonLd([
              { name: 'Beranda', path: '/' },
              { name: 'Layanan', path: '/services' },
              { name: service.name, path: `/services/${service.slug}` },
            ]),
          ],
        }}
      />
      <ServiceDetail service={service} salonInfo={salonInfo} others={others} />
    </main>
  );
}
