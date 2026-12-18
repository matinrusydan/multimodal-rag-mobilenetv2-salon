import type { Metadata } from 'next';

import { ConsultChat } from '@/components/consult/consult-chat';
import { JsonLd } from '@/components/seo/json-ld';
import { Section } from '@/components/ui/section';
import { DEFAULT_OG_IMAGE, absoluteUrl, buildBreadcrumbJsonLd } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Konsultasi Rambut AI',
  description:
    'Konsultasi perawatan rambut interaktif dengan analisis foto profil rambut otomatis untuk rekomendasi treatment yang tepat.',
  alternates: {
    canonical: '/consult',
  },
  openGraph: {
    title: 'Konsultasi Rambut AI | TIEN SALON',
    description:
      'Konsultasi perawatan rambut interaktif dengan analisis foto profil rambut otomatis untuk rekomendasi treatment yang tepat.',
    url: '/consult',
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'Konsultasi Rambut AI TIEN SALON',
      },
    ],
  },
};

export default function ConsultPage() {
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebPage',
              '@id': absoluteUrl('/consult#webpage'),
              name: 'Konsultasi Rambut AI | TIEN SALON',
              url: absoluteUrl('/consult'),
              description:
                'Asisten konsultasi perawatan rambut TIEN SALON dengan pemetaan jenis, panjang, dan volume rambut berbasis foto.',
              isPartOf: {
                '@id': absoluteUrl('/#website'),
              },
            },
            buildBreadcrumbJsonLd([
              { name: 'Beranda', path: '/home' },
              { name: 'Konsultasi', path: '/consult' },
            ]),
          ],
        }}
      />
      <Section
        eyebrow="Konsultasi"
        title="Tanya tentang rambutmu"
        titleAs="h1"
        description="Asisten TIEN SALON siap merekomendasikan perawatan rambut sesuai kebutuhanmu. Unggah foto untuk pemetaan jenis, panjang, dan karakteristik rambut secara otomatis."
      >
        <ConsultChat />
      </Section>
    </>
  );
}
