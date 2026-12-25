import type { Metadata } from 'next';

import { ReservationForm } from '@/components/reservation/reservation-form';
import { Section } from '@/components/ui/section';
import { getBookingCatalog } from '@/lib/catalog';

export const metadata: Metadata = {
  title: 'Reservasi Salon Rambut Online di Rajapolah',
  description:
    'Reservasi TIEN SALON Rajapolah, Tasikmalaya secara online. Pilih layanan, tanggal, dan jam, lalu bayar lewat QRIS. Tidak perlu membuat akun.',
  // Links such as /reservation?service=slug all point Google to this one address.
  alternates: {
    canonical: '/reservation',
  },
};

export const dynamic = 'force-dynamic';

export default async function ReservationPage() {
  return (
    <Section
      title="Atur jadwal perawatanmu"
      titleAs="h1"
      description="Bisa dengan atau tanpa akun."
      className="booking-section"
    >
      <ReservationForm initialServices={await getBookingCatalog()} />
    </Section>
  );
}
