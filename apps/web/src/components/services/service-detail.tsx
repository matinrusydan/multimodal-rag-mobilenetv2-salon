import { ChevronRight, Sparkles } from 'lucide-react';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PriceDisplay } from '@/components/ui/price-display';
import type { Service } from '@/data/services';
import { resolveServiceIcon } from '@/lib/service-icons';

type ServiceDetailProps = {
  service?: Service;
};

export function ServiceDetail({ service }: ServiceDetailProps) {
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
          <h1>{service.name}</h1>
          <div className="service-detail__meta">
            <span>{service.category}</span>
            <span>{service.durationMinutes} menit</span>
          </div>
          <PriceDisplay price={service.price} discountPrice={service.discountPrice} />
          <p>{service.description}</p>
          {service.benefits.length > 0 ? (
            <ul className="benefit-list">
              {service.benefits.map((benefit) => (
                <li key={benefit}>{benefit}</li>
              ))}
            </ul>
          ) : null}
          <Button href="/reservation" size="lg">
            Reservasi Sekarang
          </Button>
        </div>
      </div>
    </article>
  );
}
