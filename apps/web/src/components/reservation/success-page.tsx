'use client';

import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { SaveInvoiceModal } from '@/components/reservation/save-invoice-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { SESSION_KEYS } from '@/lib/constants';
import { formatDate, formatRupiah } from '@/lib/format';
import { type TienPayment, type TienReservation, readSession } from '@/lib/session';
import type { InvoiceReservation } from '@/lib/reservation-view';

type SuccessState = {
  reservation: TienReservation;
  payment: TienPayment;
};

export function SuccessPage() {
  const router = useRouter();
  const [state, setState] = useState<SuccessState | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // The page transition mounts this twice, so the flow is cleared by the next reservation form.
  useEffect(() => {
    const reservation = readSession<TienReservation>(SESSION_KEYS.reservation);
    const payment = readSession<TienPayment>(SESSION_KEYS.payment);

    if (reservation && payment) {
      setState({ reservation, payment });
    }
  }, []);

  if (!state) {
    return <LoadingSpinner label="Menyiapkan konfirmasi..." />;
  }

  const { reservation, payment } = state;
  const isGuest = reservation.userId === null;
  const invoice: InvoiceReservation = {
    ...reservation,
    payment: {
      status: payment.status === 'paid' ? 'paid' : 'awaiting_verification',
      amount: payment.amount,
      uniqueCode: Math.max(0, payment.amount - reservation.total),
      paidAt: payment.paidAt ?? null,
      rejectionReason: null,
    },
  };

  return (
    <section className="success-card">
      <div className="success-card__icon">
        <Check size={34} />
      </div>
      <h1>Reservasi Berhasil! 🎉</h1>
      <p>Tim TIEN SALON akan menghubungi Anda untuk konfirmasi.</p>
      <div className="success-card__badges">
        {payment.status === 'paid' ? (
          <>
            <Badge tone="success">Pembayaran Terverifikasi</Badge>
            <Badge tone="rose">Reservasi Dikonfirmasi</Badge>
          </>
        ) : (
          <>
            <Badge tone="amber">Menunggu Konfirmasi</Badge>
            <Badge tone="success">Pesanan Tercatat</Badge>
          </>
        )}
      </div>
      <div className="summary-card success-card__summary">
        <div className="summary-card__header">
          <p>Nomor Invoice</p>
          <strong>{reservation.id}</strong>
        </div>
        {reservation.accessCode ? (
          <div className="summary-card__header">
            <p>Kode</p>
            <strong>{reservation.accessCode}</strong>
          </div>
        ) : null}
        <ul className="success-card__services">
          {reservation.items.map((item) => (
            <li key={item.serviceId}>
              <span>{item.serviceName}</span>
              <span>{formatRupiah(item.price)}</span>
            </li>
          ))}
        </ul>
        <p>
          {formatDate(reservation.date)} pukul {reservation.time}
        </p>
        <p>Metode pembayaran: {payment.methodLabel}</p>
        <p>Status pembayaran: {payment.status}</p>
        <p>Total dibayar: {formatRupiah(payment.amount)}</p>
      </div>
      <div className="summary-card__actions">
        <Button onClick={() => setIsSaving(true)}>Simpan Invoice</Button>
        <Button variant="outline" href={isGuest ? '/reservation/check' : '/reservation/history'}>
          {isGuest ? 'Cek Reservasi' : 'Riwayat Reservasi'}
        </Button>
        <Button variant="outline" onClick={() => router.push('/reservation')}>
          Buat Reservasi Lagi
        </Button>
      </div>
      <SaveInvoiceModal reservation={invoice} open={isSaving} onClose={() => setIsSaving(false)} />
    </section>
  );
}
