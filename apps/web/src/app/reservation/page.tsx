import type { Metadata } from 'next';

import { AuthGuard } from '@/components/auth/auth-guard';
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
    <AuthGuard>
      <Section
        eyebrow="Reservasi"
        title="Atur jadwal perawatanmu"
        description="Pilih layanan, tanggal, dan jam kunjungan studio TIEN SALON sesuai waktumu."
      >
        <ReservationForm />
      </Section>
    </AuthGuard>
  );
}
