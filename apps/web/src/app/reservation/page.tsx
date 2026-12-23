import type { Metadata } from 'next';

import { ReservationForm } from '@/components/reservation/reservation-form';
import { Section } from '@/components/ui/section';

export const metadata: Metadata = {
  title: 'Reservasi',
  description: 'Atur jadwal perawatan rambut dan pilih layanan TIEN SALON secara daring.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ReservationPage() {
  return (
    <Section
      title="Atur jadwal perawatanmu"
      titleAs="h1"
      description="Bisa dengan atau tanpa akun."
      className="booking-section"
    >
      <ReservationForm />
    </Section>
  );
}
