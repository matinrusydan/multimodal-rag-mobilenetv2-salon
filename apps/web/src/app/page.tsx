import type { Metadata } from 'next';
import Link from 'next/link';

import { SplashScreen } from '@/components/splash/splash-screen';

export const metadata: Metadata = {
  title: 'TIEN SALON — Salon Perawatan Rambut & Konsultasi AI',
  description:
    'Perawatan rambut profesional, konsultasi profil rambut AI, dan reservasi online di TIEN SALON Rajapolah, Tasikmalaya.',
  alternates: {
    canonical: '/home',
  },
};

export default function SplashPage() {
  return (
    <>
      <SplashScreen />
      <nav aria-label="Tautan utama TIEN SALON" className="sr-only">
        <Link href="/home">Beranda TIEN SALON</Link>
        <Link href="/services">Katalog Layanan Rambut</Link>
        <Link href="/consult">Konsultasi Rambut AI</Link>
        <Link href="/about">Tentang TIEN SALON</Link>
        <Link href="/contact">Kontak dan Lokasi Studio</Link>
      </nav>
    </>
  );
}
