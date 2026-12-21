import { ArrowUpRight } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import { StudioMapCard } from '@/components/contact/studio-map-card';
import { JsonLd } from '@/components/seo/json-ld';
import { Button } from '@/components/ui/button';
import { getActiveSocialLinks } from '@/data/salon-info';
import { getSalonInfo } from '@/lib/salon-info';
import {
  DEFAULT_OG_IMAGE,
  absoluteUrl,
  buildBreadcrumbJsonLd,
  buildHairSalonJsonLd,
} from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Lokasi & Kontak Salon Rajapolah, Tasikmalaya',
  description:
    'Alamat TIEN SALON di Jl. Raya Rajapolah, Tasikmalaya 46155, jam buka harian 07.00–20.00, peta Google Maps, & reservasi WhatsApp.',
  alternates: {
    canonical: '/contact',
  },
  openGraph: {
    title: 'Lokasi & Kontak Salon Rajapolah, Tasikmalaya | TIEN SALON',
    description:
      'Alamat TIEN SALON di Jl. Raya Rajapolah, Tasikmalaya 46155, jam buka harian 07.00–20.00, peta Google Maps, & reservasi WhatsApp.',
    url: '/contact',
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'Kontak & Lokasi Studio TIEN SALON',
      },
    ],
  },
};

const visitNotes = [
  {
    number: '01',
    title: 'Reservasi Terjadwal',
    description:
      'Memesan jadwal lebih awal membantu stylist menyiapkan ruang dan formula perawatan sesuai kebutuhan rambutmu.',
  },
  {
    number: '02',
    title: 'Konsultasi Sebelum Datang',
    description:
      'Belum yakin memilih layanan yang paling pas? Mulai dari halaman konsultasi untuk memetakan profil rambutmu lebih dulu.',
  },
  {
    number: '03',
    title: 'Penyesuaian Waktu',
    description:
      'Bila berhalangan hadir sesuai jadwal, cukup kabari resepsionis kami lewat WhatsApp minimal dua jam sebelumnya.',
  },
];

export default async function ContactPage() {
  const salonInfo = await getSalonInfo();
  const mapsSearchUrl =
    salonInfo.mapUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(salonInfo.address)}`;
  const activeSocialLinks = getActiveSocialLinks(salonInfo.socialLinks);
  const whatsappLink = activeSocialLinks.find(
    (item) => item.platform.toLowerCase() === 'whatsapp' || item.icon.toLowerCase() === 'whatsapp',
  );

  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'ContactPage',
              '@id': absoluteUrl('/contact#webpage'),
              name: 'Kontak & Lokasi | TIEN SALON',
              url: absoluteUrl('/contact'),
              mainEntity: {
                '@id': absoluteUrl('/#hairsalon'),
              },
            },
            buildHairSalonJsonLd(salonInfo),
            buildBreadcrumbJsonLd([
              { name: 'Beranda', path: '/' },
              { name: 'Kontak', path: '/contact' },
            ]),
          ],
        }}
      />
      <div className="contact-page">
        <section className="contact-hero-section">
          <div className="site-container contact-hero">
            <div className="contact-hero__intro">
              <p className="about-eyebrow">Kontak · {salonInfo.name}</p>
              <h1>
                Mulai percakapan atau <em>kunjungi studio kami.</em>
              </h1>
              <p className="contact-hero__lead">
                Tim resepsionis kami siap membantu pertanyaan seputar perawatan rambut, rekomendasi
                layanan, hingga penjadwalan kunjungan yang paling nyaman untukmu.
              </p>

              <dl className="contact-directory">
                <div className="contact-directory__row">
                  <dt>Alamat Studio</dt>
                  <dd>
                    <p className="contact-directory__value">{salonInfo.address}</p>
                    <a
                      href={mapsSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="contact-inline-link"
                    >
                      Petunjuk Arah
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </a>
                  </dd>
                </div>

                <div className="contact-directory__row">
                  <dt>Telepon &amp; WhatsApp</dt>
                  <dd>
                    <a href={`tel:${salonInfo.phone}`} className="contact-directory__link">
                      {salonInfo.phone}
                    </a>
                    <p className="contact-directory__meta">
                      Respon cepat selama jam operasional studio.
                      {whatsappLink ? (
                        <>
                          {' '}
                          <a
                            href={whatsappLink.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="contact-inline-link"
                          >
                            Chat WhatsApp
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </a>
                        </>
                      ) : null}
                    </p>
                  </dd>
                </div>

                <div className="contact-directory__row">
                  <dt>Email Resmi</dt>
                  <dd>
                    <a href={`mailto:${salonInfo.email}`} className="contact-directory__link">
                      {salonInfo.email}
                    </a>
                    <p className="contact-directory__meta">
                      Untuk pertanyaan layanan, masukan, dan kerja sama.
                    </p>
                  </dd>
                </div>
              </dl>

              <div className="contact-hero__actions">
                <Button href="/reservation" size="md">
                  Reservasi Kunjungan
                </Button>
                <Link href="/consult" className="about-text-link">
                  Konsultasi Rambut
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <aside
              className="contact-studio"
              aria-label={`Jam operasional dan lokasi ${salonInfo.name}`}
            >
              <div className="contact-studio__head">
                <Image
                  src="/logo.svg"
                  alt={`Logo ${salonInfo.name}`}
                  width={44}
                  height={20}
                  className="contact-studio__logo"
                />
                <div>
                  <strong>{salonInfo.name}</strong>
                  <p>Jam Operasional Studio</p>
                </div>
              </div>

              <ul className="contact-hours">
                {salonInfo.operatingHours.map((item) => (
                  <li key={item.days}>
                    <span>{item.days}</span>
                    <strong>{item.hours}</strong>
                  </li>
                ))}
              </ul>

              <StudioMapCard
                salonName={salonInfo.name}
                address={salonInfo.address}
                mapEmbedUrl={salonInfo.mapEmbedUrl}
                mapsSearchUrl={mapsSearchUrl}
              />

              {activeSocialLinks.length > 0 ? (
                <div className="contact-studio__socials">
                  <span className="contact-studio__socials-label">Kanal Resmi</span>
                  <div className="contact-socials">
                    {activeSocialLinks.map((social) => (
                      <a
                        key={`${social.platform}-${social.url}`}
                        href={social.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span>{social.platform}</span>
                        <ArrowUpRight size={13} aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
            </aside>
          </div>
        </section>

        <section className="contact-section">
          <div className="site-container about-divider">
            <div className="about-section__head">
              <p className="about-eyebrow">Sebelum Berkunjung</p>
              <h2>Catatan singkat agar sesimu lebih nyaman</h2>
            </div>

            <div className="about-steps">
              {visitNotes.map((note) => (
                <article key={note.number} className="about-step">
                  <span className="about-num">{note.number}</span>
                  <h3>{note.title}</h3>
                  <p>{note.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
