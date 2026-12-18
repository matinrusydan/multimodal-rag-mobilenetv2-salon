import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { JsonLd } from '@/components/seo/json-ld';
import { ServiceDetail } from '@/components/services/service-detail';
import { services } from '@/data/services';
import { getServiceBySlug } from '@/lib/catalog';
import {
  DEFAULT_OG_IMAGE,
  buildBreadcrumbJsonLd,
  buildServiceJsonLd,
  trimMetaDescription,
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

  const description = trimMetaDescription(service.shortDescription || service.description);

  return {
    title: service.name,
    description,
    alternates: {
      canonical: `/services/${service.slug}`,
    },
    openGraph: {
      title: `${service.name} | TIEN SALON`,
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

export function generateStaticParams() {
  return services.map((service) => ({
    slug: service.slug,
  }));
}

export const dynamic = 'force-dynamic';

export default async function ServiceDetailPage({ params }: ServiceDetailPageProps) {
  const { slug } = await params;
  const service = await getServiceBySlug(slug);

  if (!service) {
    notFound();
  }

  return (
    <main className="site-section">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            buildServiceJsonLd(service),
            buildBreadcrumbJsonLd([
              { name: 'Beranda', path: '/home' },
              { name: 'Layanan', path: '/services' },
              { name: service.name, path: `/services/${service.slug}` },
            ]),
          ],
        }}
      />
      <ServiceDetail service={service} />
    </main>
  );
}
