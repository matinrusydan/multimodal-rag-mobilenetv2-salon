import type { Metadata } from 'next';

import { ReservationCheck } from '@/components/reservation/reservation-check';
import { Section } from '@/components/ui/section';

export const metadata: Metadata = {
  title: 'Cek Reservasi',
  description: 'Lihat status reservasi dan pembayaran TIEN SALON dengan kode reservasimu.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ReservationCheckPage() {
  return (
    <Section
      title="Cek reservasi"
      titleAs="h1"
      description="Masukkan kode reservasi untuk melihat status dan pembayarannya."
    >
      <ReservationCheck />
    </Section>
  );
}
