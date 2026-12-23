import type { Metadata } from 'next';

import { AuthGuard } from '@/components/auth/auth-guard';
import { ReservationHistory } from '@/components/reservation/reservation-history';
import { Section } from '@/components/ui/section';

export const metadata: Metadata = {
  title: 'Riwayat Reservasi',
  description: 'Jadwal, pembayaran, dan invoice reservasimu di TIEN SALON.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ReservationHistoryPage() {
  return (
    <AuthGuard redirectTo="/auth?redirect=/reservation/history">
      <Section
        title="Riwayat reservasi"
        titleAs="h1"
        description="Jadwal, pembayaran, dan invoicenya ada di tiap reservasi."
      >
        <ReservationHistory />
      </Section>
    </AuthGuard>
  );
}
