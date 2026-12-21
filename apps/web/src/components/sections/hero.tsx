import { HairScissorsHeroLoader } from '@/components/sections/hair-scissors-hero-loader';
import { Button } from '@/components/ui/button';
import { salonInfo as fallback } from '@/data/salon-info';

export function Hero({ tagline }: { tagline?: string }) {
  const text = tagline || fallback.tagline;
  return (
    <section className="hero-section relative z-20 overflow-visible">
      <div className="site-container hero-section__grid">
        <div className="section-heading relative z-10">
          <p className="section-heading__eyebrow">Salon Rambut Modern · Rajapolah, Tasikmalaya</p>
          <h1>
            Tampil cantik dan percaya diri bersama <span>TIEN SALON</span>
          </h1>
          <p>
            {text} Studio perawatan rambut di Rajapolah, Tasikmalaya dengan katalog layanan lengkap,
            konsultasi profil rambut AI, dan reservasi mudah.
          </p>
          <div className="hero-section__actions">
            <Button href="/reservation" size="lg">
              Reservasi Sekarang
            </Button>
            <Button href="/services" variant="secondary" size="lg">
              Lihat Layanan
            </Button>
          </div>
        </div>
        <div className="hero-section__visual relative z-30 overflow-visible">
          <HairScissorsHeroLoader />
        </div>
      </div>
    </section>
  );
}
