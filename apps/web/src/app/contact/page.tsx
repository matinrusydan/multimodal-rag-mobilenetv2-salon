import {
  ArrowUpRight,
  AtSign,
  Clock,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Music2,
  Phone,
} from 'lucide-react';
import type { Metadata } from 'next';

import { Button } from '@/components/ui/button';
import { Section } from '@/components/ui/section';
import { getSalonInfo } from '@/lib/salon-info';

export const metadata: Metadata = {
  title: 'Kontak',
  description: 'Informasi kontak, alamat studio, jam operasional, dan kanal resmi TIEN SALON.',
};

const socialIcons = {
  Instagram: AtSign,
  Facebook: Globe,
  TikTok: Music2,
  WhatsApp: MessageCircle,
} as const;

export default async function ContactPage() {
  const salonInfo = await getSalonInfo();
  const mapsSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(salonInfo.address)}`;

  return (
    <Section
      eyebrow="Hubungi Kami"
      title="Kami siap membantu merencanakan perawatan rambutmu"
      description="Kunjungi studio kami, hubungi tim resepsionis, atau mulai konsultasi online kapan saja."
    >
      <div className="contact-grid">
        <article className="contact-card">
          <span className="contact-card__icon" aria-hidden="true">
            <MapPin size={22} />
          </span>
          <h2>Lokasi Studio</h2>
          <p>{salonInfo.address}</p>
          <a href={mapsSearchUrl} target="_blank" rel="noreferrer" className="contact-card__action">
            Buka di Google Maps <ArrowUpRight size={16} />
          </a>
        </article>

        <article className="contact-card">
          <span className="contact-card__icon" aria-hidden="true">
            <Phone size={22} />
          </span>
          <h2>Telepon &amp; WhatsApp</h2>
          <a href={`tel:${salonInfo.phone}`} className="contact-card__link">
            {salonInfo.phone}
          </a>
          <p className="contact-card__meta">Respon cepat selama jam operasional studio</p>
        </article>

        <article className="contact-card">
          <span className="contact-card__icon" aria-hidden="true">
            <Mail size={22} />
          </span>
          <h2>Email Resmi</h2>
          <a href={`mailto:${salonInfo.email}`} className="contact-card__link">
            {salonInfo.email}
          </a>
          <p className="contact-card__meta">Untuk pertanyaan layanan &amp; kerja sama</p>
        </article>
      </div>

      <div className="contact-hub">
        <div className="contact-hub__info">
          <div className="contact-hub__block">
            <div className="contact-hub__heading">
              <span className="contact-card__icon" aria-hidden="true">
                <Clock size={20} />
              </span>
              <div>
                <p className="section-heading__eyebrow">Waktu Layanan</p>
                <h2>Jam Operasional</h2>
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
          </div>

          <div className="contact-hub__block">
            <h3>Kanal Sosial Media</h3>
            <div className="contact-socials">
              {salonInfo.socialLinks.map((social) => {
                const Icon = socialIcons[social.icon as keyof typeof socialIcons] ?? ArrowUpRight;

                return (
                  <a key={social.platform} href={social.url} target="_blank" rel="noreferrer">
                    <Icon size={16} aria-hidden="true" />
                    <span>{social.platform}</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                );
              })}
            </div>
          </div>

          <div className="contact-hub__actions">
            <Button href="/reservation" size="lg">
              Reservasi Sekarang
            </Button>
            <Button href="/consult" variant="secondary" size="lg">
              Konsultasi AI
            </Button>
          </div>
        </div>

        <div className="contact-hub__map">
          <div className="contact-hub__map-bar">
            <MapPin size={16} aria-hidden="true" />
            <span>Lokasi Studio • {salonInfo.name}</span>
          </div>
          <iframe
            title={`Lokasi ${salonInfo.name}`}
            src={salonInfo.mapEmbedUrl}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </div>
    </Section>
  );
}
