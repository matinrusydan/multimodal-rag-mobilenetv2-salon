import { ChevronRight, Sparkles } from 'lucide-react';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PriceDisplay } from '@/components/ui/price-display';
import type { SalonInfo } from '@/data/salon-info';
import { getServiceGuide } from '@/data/service-guides';
import type { Service } from '@/data/services';
import { formatRupiah } from '@/lib/format';
import { serviceSearchTerm } from '@/lib/seo';
import { resolveServiceIcon } from '@/lib/service-icons';

type ServiceDetailProps = {
  service?: Service;
  salonInfo?: SalonInfo;
  others?: Service[];
};

export function ServiceDetail({ service, salonInfo, others = [] }: ServiceDetailProps) {
  if (!service) {
    return (
      <div className="site-container service-detail__empty">
        <EmptyState
          icon={<Sparkles size={26} />}
          title="Layanan ini tidak tersedia."
          description="Layanan yang kamu cari tidak ditemukan di katalog layanan TIEN SALON."
          actionHref="/services"
          actionLabel="Kembali ke Katalog Layanan"
        />
      </div>
    );
  }

  const guide = getServiceGuide(service.category);

  return (
    <article className="site-container service-detail">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Beranda</Link>
        <ChevronRight size={16} />
        <Link href="/services">Layanan</Link>
        <ChevronRight size={16} />
        <span>{service.name}</span>
      </nav>
      <div className="service-detail__grid">
        <div className="service-detail__image">
          <img
            src={resolveServiceIcon(service.image)}
            alt={`Layanan ${service.name}`}
            width={220}
            height={220}
            className="object-contain"
          />
        </div>
        <div className="service-detail__content">
          {service.isFeatured ? <Badge>Unggulan</Badge> : null}
          <h1>
            {service.name} <span>{serviceSearchTerm(service.category)} di Rajapolah</span>
          </h1>
          <div className="service-detail__meta">
            <span>{service.category}</span>
            <span>{service.durationMinutes} menit</span>
          </div>
          <PriceDisplay price={service.price} discountPrice={service.discountPrice} />
          <p>{guide?.included} Harga sama untuk rambut pendek dan panjang.</p>
          <p>{service.description}</p>
          {service.benefits.length > 0 ? (
            <ul className="benefit-list">
              {service.benefits.map((benefit) => (
                <li key={benefit}>{benefit}</li>
              ))}
            </ul>
          ) : null}
          <Button href={`/reservation?service=${service.slug}`} size="lg">
            Reservasi Sekarang
          </Button>
        </div>
      </div>
      {guide ? (
        <section className="service-guide" aria-label={`Panduan ${service.name}`}>
          <div>
            <h2>Sebelum datang</h2>
            <ul>
              {guide.before.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2>Setelah perawatan</h2>
            <ul>
              {guide.after.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
          <p>
            Ini saran umum, jadi ikuti stylist kalau arahannya berbeda. Belum yakin cocok atau
            tidak? <Link href="/consult">Tanya dulu di halaman konsultasi</Link>.
          </p>
        </section>
      ) : null}
      {salonInfo ? (
        <section className="service-visit" aria-labelledby="service-visit-heading">
          <h2 id="service-visit-heading">Lokasi dan jam buka</h2>
          <p>
            {service.name} dikerjakan di {salonInfo.name}, sekitar {service.durationMinutes} menit.
            Kamu bisa memilih tanggal dan jam secara online, tanpa harus membuat akun.
          </p>
          <dl>
            <div>
              <dt>Alamat</dt>
              <dd>
                <a href={salonInfo.mapUrl} target="_blank" rel="noopener noreferrer">
                  {salonInfo.address}
                </a>
              </dd>
            </div>
            <div>
              <dt>Jam buka</dt>
              <dd>
                {salonInfo.operatingHours.map((item) => (
                  <span key={item.days}>
                    {item.days}, {item.hours}
                  </span>
                ))}
              </dd>
            </div>
            <div>
              <dt>Telepon</dt>
              <dd>
                <a href={`tel:${salonInfo.phone.replace(/[^\d+]/g, '')}`}>{salonInfo.phone}</a>
              </dd>
            </div>
          </dl>
        </section>
      ) : null}
      {others.length > 0 ? (
        <nav className="service-others" aria-labelledby="service-others-heading">
          <h2 id="service-others-heading">Layanan lainnya</h2>
          <ul>
            {others.map((item) => (
              <li key={item.id}>
                <Link href={`/services/${item.slug}`}>{item.name}</Link>
                <span>{formatRupiah(item.discountPrice ?? item.price)}</span>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </article>
  );
}
