import { Clock, Gem, HeartHandshake, ScanFace, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';

import { Button } from '@/components/ui/button';
import { Section } from '@/components/ui/section';
import { getSalonInfo } from '@/lib/salon-info';

export const metadata: Metadata = {
  title: 'Tentang',
  description:
    'Mengenal TIEN SALON: filosofi perawatan rambut modern, analisis profil rambut AI, dan pengalaman reservasi digital.',
};

const pillars = [
  {
    title: 'Visi',
    description:
      'Menjadi salon pilihan untuk perawatan rambut yang elegan, terukur, dan nyaman bagi setiap karakter rambut.',
    icon: Sparkles,
  },
  {
    title: 'Misi',
    description:
      'Memadukan keahlian stylist, produk terkurasi, dan konsultasi digital agar perawatan tepat sasaran.',
    icon: HeartHandshake,
  },
  {
    title: 'Konsultasi Cerdas',
    description:
      'Analisis visual profil rambut membantu memahami jenis, panjang, dan indikasi kondisi sebelum memilih treatment.',
    icon: ScanFace,
  },
  {
    title: 'Standar Ambience',
    description:
      'Ruang studio bersih, tenang, dan bernuansa blush-burgundy agar setiap sesi terasa personal.',
    icon: Gem,
  },
];

const steps = [
  {
    number: '01',
    title: 'Konsultasi & Analisis',
    description:
      'Tanyakan kebutuhan rambutmu atau unggah foto tampak belakang untuk melihat profil rambut sebelum treatment.',
  },
  {
    number: '02',
    title: 'Pilih Layanan & Jadwal',
    description:
      'Jelajahi katalog layanan lengkap beserta estimasi durasi dan harga transparan, lalu tentukan waktu kunjungan.',
  },
  {
    number: '03',
    title: 'Nikmati Ritual di Salon',
    description:
      'Datang sesuai jadwal reservasi dan nikmati perawatan yang disesuaikan oleh tim stylist TIEN SALON.',
  },
];

export default async function AboutPage() {
  const salonInfo = await getSalonInfo();
  const primaryHours = salonInfo.operatingHours[0];

  return (
    <>
      <section className="site-section">
        <div className="site-container about-hero">
          <div className="about-hero__story">
            <p className="section-heading__eyebrow">Tentang {salonInfo.name}</p>
            <h1>
              Ritual perawatan rambut modern yang <span>personal &amp; terukur</span>
            </h1>
            <p>
              TIEN SALON menggabungkan sentuhan hangat stylist berpengalaman dengan pendekatan
              konsultasi berbasis profil rambut, sehingga setiap treatment dipilih sesuai kebutuhan
              unik helai rambutmu.
            </p>
            <p>
              Dari identifikasi karakter rambut, rekomendasi perawatan yang jelas, hingga reservasi
              jadwal online—semuanya dirancang rapi dalam satu pengalaman digital yang nyaman.
            </p>
            <div className="about-hero__tags">
              <span>Analisis Profil Rambut AI</span>
              <span>Katalog &amp; Jadwal Transparan</span>
              <span>Stylist Berpengalaman</span>
            </div>
            <div className="hero-section__actions">
              <Button href="/consult" size="lg">
                Mulai Konsultasi AI
              </Button>
              <Button href="/services" variant="secondary" size="lg">
                Jelajahi Layanan
              </Button>
            </div>
          </div>

          <aside className="about-showcase">
            <div className="about-showcase__head">
              <div className="about-showcase__crest">
                <Image src="/images/logo.svg" alt="Logo TIEN SALON" width={54} height={26} />
              </div>
              <div>
                <strong>{salonInfo.name}</strong>
                <p>{salonInfo.tagline}</p>
              </div>
            </div>

            <div className="about-showcase__stats">
              {salonInfo.stats.map((stat) => (
                <div key={stat.label} className="about-showcase__stat">
                  <strong>{stat.value}</strong>
                  <span>{stat.label}</span>
                </div>
              ))}
            </div>

            <blockquote className="about-showcase__quote">
              &ldquo;Setiap helai rambut memiliki karakter unik—perawatan terbaik selalu dimulai
              dari pemahaman yang tepat.&rdquo;
            </blockquote>

            {primaryHours ? (
              <div className="about-showcase__hours">
                <Clock size={18} aria-hidden="true" />
                <span>
                  Buka {primaryHours.days}: <strong>{primaryHours.hours}</strong>
                </span>
              </div>
            ) : null}
          </aside>
        </div>
      </section>

      <Section
        eyebrow="Filosofi & Nilai"
        title="Empat pilar di balik setiap ritual"
        description="Dirancang untuk memberi hasil yang konsisten, aman, dan sesuai karakter rambutmu."
      >
        <div className="benefit-grid">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="benefit-card">
                <span aria-hidden="true">
                  <Icon size={24} />
                </span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            );
          })}
        </div>
      </Section>

      <Section
        eyebrow="Alur Kunjungan"
        title="Tiga langkah mudah menuju rambut terbaikmu"
        description="Mulai dari konsultasi online hingga sesi perawatan langsung bersama tim kami."
      >
        <div className="about-steps">
          {steps.map((step) => (
            <article key={step.number} className="about-step">
              <span className="about-step__num">{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </article>
          ))}
        </div>

        <div className="cta-banner about-cta">
          <div>
            <p className="section-heading__eyebrow">Siap berkunjung?</p>
            <h2>Jadwalkan ritual perawatan rambutmu atau konsultasikan dengan kami.</h2>
          </div>
          <div className="about-cta__actions">
            <Button href="/reservation" variant="secondary" size="lg">
              Reservasi Sekarang
            </Button>
            <Button href="/contact" variant="outline" size="lg" className="about-cta__ghost">
              Hubungi Kami
            </Button>
          </div>
        </div>
      </Section>
    </>
  );
}
