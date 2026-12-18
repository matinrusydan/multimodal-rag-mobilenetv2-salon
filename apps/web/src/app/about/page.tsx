import { ArrowUpRight, Clock, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import { JsonLd } from '@/components/seo/json-ld';
import { Button } from '@/components/ui/button';
import { getSalonInfo } from '@/lib/salon-info';
import {
  DEFAULT_OG_IMAGE,
  absoluteUrl,
  buildBreadcrumbJsonLd,
  buildHairSalonJsonLd,
} from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Tentang Kami',
  description:
    'Mengenal TIEN SALON di Rajapolah, Tasikmalaya: filosofi perawatan rambut personal, konsultasi AI, dan reservasi daring.',
  alternates: {
    canonical: '/about',
  },
  openGraph: {
    title: 'Tentang Kami | TIEN SALON',
    description:
      'Mengenal TIEN SALON di Rajapolah, Tasikmalaya: filosofi perawatan rambut personal, konsultasi AI, dan reservasi daring.',
    url: '/about',
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'Tentang TIEN SALON',
      },
    ],
  },
};

const principles = [
  {
    number: '01',
    title: 'Pendekatan Personal',
    description:
      'Setiap helai memiliki tekstur dan riwayat berbeda. Sesi perawatan disesuaikan dengan kondisi rambut, bukan resep seragam.',
  },
  {
    number: '02',
    title: 'Konsultasi Berbasis Profil',
    description:
      'Analisis visual profil rambut membantu membaca jenis tekstur, panjang relatif, dan volume sebelum tindakan dimulai.',
  },
  {
    number: '03',
    title: 'Produk & Teknik Terkurasi',
    description:
      'Menggabungkan keahlian stylist, formula perawatan terpilih, dan rincian durasi serta tarif yang transparan sejak awal.',
  },
  {
    number: '04',
    title: 'Ruang yang Tenang',
    description:
      'Studio dirancang bersih dan tertata rapi agar waktu perawatan berlangsung nyaman tanpa tergesa.',
  },
];

const steps = [
  {
    number: '01',
    title: 'Konsultasi & Profil Rambut',
    description:
      'Ajukan pertanyaan perawatan atau unggah foto rambut tampak belakang untuk melihat ringkasan karakter rambut sebelum datang.',
  },
  {
    number: '02',
    title: 'Pilih Layanan & Jadwal',
    description:
      'Telusuri katalog layanan lengkap dengan estimasi durasi dan tarif reguler, lalu tentukan waktu kunjungan.',
  },
  {
    number: '03',
    title: 'Nikmati Perawatan di Studio',
    description:
      'Datang sesuai jadwal reservasi dan jalani sesi perawatan yang disiapkan oleh tim stylist TIEN SALON.',
  },
];

export default async function AboutPage() {
  const salonInfo = await getSalonInfo();
  const hoursSummary = salonInfo.operatingHours
    .map((item) => `${item.days}: ${item.hours}`)
    .join(' · ');

  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'AboutPage',
              '@id': absoluteUrl('/about#webpage'),
              name: 'Tentang Kami | TIEN SALON',
              url: absoluteUrl('/about'),
              mainEntity: {
                '@id': absoluteUrl('/#hairsalon'),
              },
            },
            buildHairSalonJsonLd(salonInfo),
            buildBreadcrumbJsonLd([
              { name: 'Beranda', path: '/home' },
              { name: 'Tentang', path: '/about' },
            ]),
          ],
        }}
      />
      <div className="about-page">
        <section className="about-hero-section">
          <div className="site-container about-hero">
            <div className="about-hero__story">
              <p className="about-eyebrow">Tentang {salonInfo.name}</p>
              <h1>
                Perawatan rambut yang dimulai dari <em>memahami helainya.</em>
              </h1>
              <p>
                TIEN SALON memadukan keahlian stylist berpengalaman dengan konsultasi berbasis
                profil rambut, sehingga setiap treatment dipilih selaras dengan kebutuhan unik
                rambutmu.
              </p>
              <p>
                Mulai dari membaca karakter tekstur dan panjang rambut, meninjau estimasi durasi
                serta tarif, hingga memesan jadwal kunjungan secara daring dalam satu alur yang
                ringkas.
              </p>
              <div className="about-hero__actions">
                <Button href="/consult" size="md">
                  Mulai Konsultasi
                </Button>
                <Link href="/services" className="about-text-link">
                  Lihat Daftar Layanan
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <aside className="about-profile" aria-label={`Profil ${salonInfo.name}`}>
              <div className="about-profile__head">
                <Image
                  src="/logo.svg"
                  alt={`Logo ${salonInfo.name}`}
                  width={48}
                  height={22}
                  className="about-profile__logo"
                />
                <div className="about-profile__brand">
                  <strong>{salonInfo.name}</strong>
                  <p>{salonInfo.tagline}</p>
                </div>
              </div>

              <div className="about-profile__stats">
                {salonInfo.stats.map((stat) => (
                  <div key={stat.label} className="about-profile__stat">
                    <strong>{stat.value}</strong>
                    <span>{stat.label}</span>
                  </div>
                ))}
              </div>

              <blockquote className="about-profile__quote">
                &ldquo;Setiap helai rambut memiliki karakter yang berbeda. Perawatan terbaik selalu
                dimulai dari pemahaman yang tepat.&rdquo;
              </blockquote>

              <div className="about-profile__meta">
                {hoursSummary ? (
                  <div className="about-profile__meta-item">
                    <Clock size={15} aria-hidden="true" />
                    <span>Buka {hoursSummary}</span>
                  </div>
                ) : null}
                {salonInfo.address ? (
                  <div className="about-profile__meta-item">
                    <MapPin size={15} aria-hidden="true" />
                    <span>{salonInfo.address}</span>
                  </div>
                ) : null}
              </div>
            </aside>
          </div>
        </section>

        <section className="about-section">
          <div className="site-container about-divider">
            <div className="about-principles">
              <div className="about-principles__intro">
                <p className="about-eyebrow">Prinsip Kami</p>
                <h2>Standar di balik setiap sesi</h2>
                <p>
                  Dirancang untuk memberi hasil yang terukur, aman, dan selaras dengan kondisi
                  rambut masing-masing pelanggan.
                </p>
              </div>

              <div className="about-principles__grid">
                {principles.map((item) => (
                  <article key={item.number} className="about-principle">
                    <span className="about-num">{item.number}</span>
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="about-section">
          <div className="site-container about-divider">
            <div className="about-section__head">
              <p className="about-eyebrow">Alur Kunjungan</p>
              <h2>Tiga langkah sebelum datang ke studio</h2>
            </div>

            <div className="about-steps">
              {steps.map((step) => (
                <article key={step.number} className="about-step">
                  <span className="about-num">{step.number}</span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="about-section about-section--closing">
          <div className="site-container">
            <div className="about-closing">
              <div className="about-closing__copy">
                <p className="about-eyebrow">Kunjungan Studio</p>
                <h2>Siap menjadwalkan perawatan rambutmu?</h2>
                <p>Pilih waktu yang paling nyaman atau tanyakan rekomendasi layanan lebih dulu.</p>
              </div>
              <div className="about-closing__actions">
                <Button href="/reservation" size="md">
                  Reservasi Sekarang
                </Button>
                <Button href="/contact" variant="secondary" size="md">
                  Hubungi Kami
                </Button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
