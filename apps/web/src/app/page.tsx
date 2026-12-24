import type { Metadata } from 'next';

import { CTABanner } from '@/components/sections/cta-banner';
import { FeaturedServices } from '@/components/sections/featured-services';
import { Hero } from '@/components/sections/hero';
import { Testimonials } from '@/components/sections/testimonials';
import { WhyChooseUs } from '@/components/sections/why-choose-us';
import { JsonLd } from '@/components/seo/json-ld';
import { SplashScreen } from '@/components/splash/splash-screen';
import { getServices } from '@/lib/catalog';
import { getSalonInfo } from '@/lib/salon-info';
import { DEFAULT_OG_IMAGE, buildHairSalonJsonLd, buildWebSiteJsonLd } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    absolute: 'Salon Rambut di Rajapolah, Tasikmalaya | TIEN SALON',
  },
  description:
    'Salon rambut di Rajapolah, Tasikmalaya. Lihat harga potong rambut, smoothing, cat rambut, dan hair spa, lalu atur jadwalmu secara online.',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'Salon Rambut di Rajapolah, Tasikmalaya | TIEN SALON',
    description:
      'Salon rambut di Rajapolah, Tasikmalaya. Lihat harga potong rambut, smoothing, cat rambut, dan hair spa, lalu atur jadwalmu secara online.',
    url: '/',
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'TIEN SALON — Salon Rambut Rajapolah, Tasikmalaya',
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
      <SplashScreen />
      <Hero tagline={salonInfo.tagline} />
      <FeaturedServices services={services} />
      <WhyChooseUs />
      <Testimonials />
      <CTABanner />
    </>
  );
}
