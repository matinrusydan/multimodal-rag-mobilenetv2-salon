import type { Metadata } from 'next';

import { CTABanner } from '@/components/sections/cta-banner';
import { FeaturedServices } from '@/components/sections/featured-services';
import { Hero } from '@/components/sections/hero';
import { Testimonials } from '@/components/sections/testimonials';
import { WhyChooseUs } from '@/components/sections/why-choose-us';
import { JsonLd } from '@/components/seo/json-ld';
import { getServices } from '@/lib/catalog';
import { getSalonInfo } from '@/lib/salon-info';
import { DEFAULT_OG_IMAGE, buildHairSalonJsonLd, buildWebSiteJsonLd } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    absolute: 'TIEN SALON — Salon Perawatan Rambut & Konsultasi AI',
  },
  description:
    'Layanan perawatan rambut profesional, konsultasi profil rambut AI, dan reservasi online mudah di TIEN SALON Tasikmalaya.',
  alternates: {
    canonical: '/home',
  },
  openGraph: {
    title: 'TIEN SALON — Salon Perawatan Rambut & Konsultasi AI',
    description:
      'Layanan perawatan rambut profesional, konsultasi profil rambut AI, dan reservasi online mudah di TIEN SALON Tasikmalaya.',
    url: '/home',
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'TIEN SALON — Perawatan Rambut Modern & Konsultasi AI',
      },
    ],
  },
};

export default async function HomePage() {
  const [salonInfo, services] = await Promise.all([getSalonInfo(), getServices()]);
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [buildWebSiteJsonLd(), buildHairSalonJsonLd(salonInfo, services)],
        }}
      />
      <Hero tagline={salonInfo.tagline} />
      <FeaturedServices services={services} />
      <WhyChooseUs />
      <Testimonials />
      <CTABanner />
    </>
  );
}
