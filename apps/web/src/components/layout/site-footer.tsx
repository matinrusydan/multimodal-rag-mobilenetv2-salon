'use client';

import { AtSign, Globe, MessageCircle, Music2, Play } from 'lucide-react';
import Link from 'next/link';

import { BrandLogo } from '@/components/brand/brand-logo';
import { Button } from '@/components/ui/button';
import { getActiveSocialLinks } from '@/data/salon-info';
import { useSalonInfo } from '@/lib/use-salon-info';
import { useServiceLinks } from '@/lib/use-service-links';
import { cn } from '@/lib/utils';

type FooterLink = {
  label: string;
  href: string;
};

type FooterColumn = {
  title: string;
  links: FooterLink[];
};

type SiteFooterProps = {
  className?: string;
};

const socialIcons = {
  Instagram: AtSign,
  Facebook: Globe,
  TikTok: Music2,
  WhatsApp: MessageCircle,
  YouTube: Play,
  Website: Globe,
};

export function SiteFooter({ className }: SiteFooterProps) {
  const salonInfo = useSalonInfo();
  const serviceLinks = useServiceLinks(4);
  const activeSocialLinks = getActiveSocialLinks(salonInfo.socialLinks);

  return (
    <footer className={cn('site-footer', className)}>
      <div className="site-container site-footer__grid">
        <div className="site-footer__brand">
          <BrandLogo href="/" />
          <p>{salonInfo.tagline}</p>
          <Button href="/reservation">Reservasi Sekarang</Button>
        </div>
        <div className="site-footer__column">
          <h3>Navigasi</h3>
          <Link href="/">Beranda</Link>
          <Link href="/services">Layanan</Link>
          <Link href="/consult">Konsultasi AI</Link>
          <Link href="/about">Tentang</Link>
          <Link href="/contact">Kontak</Link>
        </div>
        <div className="site-footer__column">
          <h3>Layanan</h3>
          {serviceLinks.map((service) => (
            <Link key={service.id} href={`/services/${service.slug}`}>
              {service.name}
            </Link>
          ))}
          <Link href="/services">Lihat Semua</Link>
        </div>
        <div className="site-footer__column">
          <h3>Akun &amp; Reservasi</h3>
          <Link href="/reservation">Buat Reservasi</Link>
          <Link href="/reservation/check">Cek Reservasi</Link>
          <Link href="/consult">Analisis Rambut</Link>
          <Link href="/auth">Masuk</Link>
          <Link href="/auth?mode=register">Daftar</Link>
        </div>
      </div>
      <div className="site-container site-footer__bottom">
        <div>
          <h3>Jam Operasional</h3>
          {salonInfo.operatingHours.map((item) => (
            <p key={item.days}>
              {item.days}: {item.hours}
            </p>
          ))}
        </div>
        {activeSocialLinks.length > 0 ? (
          <div className="site-footer__socials">
            {activeSocialLinks.map((social) => {
              const Icon = socialIcons[social.icon as keyof typeof socialIcons] ?? Globe;

              return (
                <a
                  key={`${social.platform}-${social.url}`}
                  href={social.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={social.platform}
                >
                  <Icon size={18} />
                </a>
              );
            })}
          </div>
        ) : null}
        <p className="site-footer__copyright">© 2026 TIEN SALON. All rights reserved.</p>
      </div>
    </footer>
  );
}
