'use client';

import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { SaveInvoiceModal } from '@/components/reservation/save-invoice-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { SESSION_KEYS } from '@/lib/constants';
import { formatDate, formatRupiah } from '@/lib/format';
import { type TienReservation, readSession } from '@/lib/session';
import type { Reservation } from '@rag-salon/shared-types';

/** The server decides what was booked and paid; browser storage only says which booking to ask for. */
async function fetchReservation({ accessCode, id }: TienReservation): Promise<Reservation | null> {
  const res = accessCode
    ? await fetch('/api/reservations/track', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accessCode }),
      })
    : await fetch('/api/reservations', { cache: 'no-store' });
  if ([400, 401, 403, 404].includes(res.status)) return null;
  if (!res.ok) throw new Error('lookup failed');
  // The code lookup wraps the booking as { reservation, payment }; the account list is an array.
  const { data } = (await res.json()) as { data: { reservation: Reservation } | Reservation[] };
  return (Array.isArray(data) ? data.find((item) => item.id === id) : data.reservation) ?? null;
}

export function SuccessPage() {
  const router = useRouter();
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // The page transition mounts this twice, so the flow is cleared by the next reservation form.
  const load = useCallback(async () => {
    setHasFailed(false);
    const saved = readSession<TienReservation>(SESSION_KEYS.reservation);
    if (!saved) return;
    try {
      const found = await fetchReservation(saved);
      if (found?.payment?.status === 'paid') setReservation(found);
      else router.replace(found ? '/payment' : '/reservation');
    } catch {
      setHasFailed(true);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  if (hasFailed) {
    return (
      <div className="resv-blank" role="alert">
        <p>Status pembayaran belum bisa dicek. Reservasi kamu tetap tersimpan.</p>
        <Button onClick={() => void load()}>Coba lagi</Button>
      </div>
    );
  }

  if (!reservation?.payment) {
    return <LoadingSpinner label="Memeriksa pembayaran..." />;
  }

  const { payment } = reservation;
  const isGuest = reservation.userId === null;

  return (
    <section className="success-card">
      <div className="success-card__icon">
        <Check size={34} />
      </div>
      <h1>Reservasi Berhasil! 🎉</h1>
      <p>Tim TIEN SALON akan menghubungi Anda untuk konfirmasi.</p>
      <div className="success-card__badges">
        <Badge tone="success">Pembayaran Terverifikasi</Badge>
        <Badge tone="rose">Reservasi Dikonfirmasi</Badge>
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
        <p>Status pembayaran: Lunas</p>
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
      <SaveInvoiceModal
        reservation={reservation}
        open={isSaving}
        onClose={() => setIsSaving(false)}
      />
    </section>
  );
}
