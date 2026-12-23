'use client';

import type { Reservation } from '@rag-salon/shared-types';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { InvoicePaper } from '@/components/reservation/invoice-paper';
import { ReservationActions } from '@/components/reservation/reservation-actions';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { formatRupiah } from '@/lib/format';
import {
  BOOKING_LABEL,
  isUpcoming,
  payableTotal,
  paymentLabel,
  serviceNames,
} from '@/lib/reservation-view';
import { useAuth } from '@/lib/use-auth';
import { cn } from '@/lib/utils';

const MONTH = new Intl.DateTimeFormat('id-ID', { month: 'short' });

export function groupReservations(all: Reservation[], now = new Date()) {
  const byVisit = (a: Reservation, b: Reservation) =>
    `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`);
  const upcoming = all.filter((item) => isUpcoming(item, now)).sort(byVisit);
  const past = all
    .filter((item) => !isUpcoming(item, now))
    .sort(byVisit)
    .reverse();
  const years = [...new Set(past.map((item) => item.date.slice(0, 4)))];
  return [
    { title: 'Akan datang', items: upcoming },
    ...years.map((year) => ({
      title: `Sudah lewat, ${year}`,
      items: past.filter((item) => item.date.startsWith(year)),
    })),
  ].filter((group) => group.items.length > 0);
}

export function ReservationHistory() {
  const { user } = useAuth();
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [hasError, setHasError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Phones show the list or the detail; wide screens always show both.
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const detailRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    setHasError(false);
    setReservations(null);
    try {
      const res = await fetch('/api/reservations', { cache: 'no-store' });
      const body = (await res.json().catch(() => null)) as { data?: Reservation[] } | null;
      if (!res.ok || !body?.data) throw new Error('load failed');
      setReservations(body.data);
    } catch {
      setHasError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => groupReservations(reservations ?? []), [reservations]);

  if (hasError) {
    return (
      <div className="resv-blank" role="alert">
        <h2>Riwayat belum bisa dimuat</h2>
        <p>Reservasi dan pembayaranmu tidak berubah. Periksa koneksi internet, lalu coba lagi.</p>
        <Button type="button" onClick={() => void load()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  if (!reservations) return <LoadingSpinner label="Memuat riwayat reservasi..." />;

  if (groups.length === 0) {
    return (
      <div className="resv-blank">
        <h2>Belum ada reservasi</h2>
        <p>
          Pernah reservasi tanpa akun? Buka lewat{' '}
          <Link href="/reservation/check">Cek Reservasi</Link> dengan kodemu.
        </p>
        <Button href="/reservation">Buat reservasi</Button>
      </div>
    );
  }

  const selected = reservations.find((item) => item.id === selectedId) ?? groups[0].items[0];
  const invoice = { ...selected, customerName: selected.customerName ?? user?.name };

  const openDetail = (id: string) => {
    setSelectedId(id);
    setIsDetailOpen(true);
    if (window.matchMedia('(max-width: 56rem)').matches) {
      window.scrollTo(0, 0);
      window.requestAnimationFrame(() => detailRef.current?.focus({ preventScroll: true }));
    }
  };

  return (
    <div className={cn('resv-split resv-history', isDetailOpen && 'resv-history--detail')}>
      <section className="resv-history__list" aria-label="Daftar reservasi">
        {groups.map((group) => (
          <div key={group.title}>
            <h2 className="resv-history__group">{group.title}</h2>
            <ul>
              {group.items.map((item) => {
                const { label, tone } = paymentLabel(item);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="resv-row"
                      aria-pressed={item.id === selected.id}
                      onClick={() => openDetail(item.id)}
                    >
                      <span className="resv-row__date">
                        <strong>{Number(item.date.slice(8))}</strong>
                        {MONTH.format(new Date(`${item.date}T00:00:00`))}
                      </span>
                      <span className="resv-row__main">
                        <strong>{serviceNames(item)}</strong>
                        <span>
                          Pukul {item.time}, {BOOKING_LABEL[item.status].toLowerCase()}
                        </span>
                      </span>
                      <span className="resv-row__end">
                        <strong>{formatRupiah(payableTotal(item))}</strong>
                        <span className={`resv-status resv-status--${tone}`}>{label}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
      <section
        ref={detailRef}
        className="resv-history__detail"
        aria-label="Reservasi terpilih"
        tabIndex={-1}
      >
        <button type="button" className="resv-history__back" onClick={() => setIsDetailOpen(false)}>
          Kembali ke riwayat
        </button>
        <InvoicePaper reservation={invoice} />
        <ReservationActions key={invoice.id} reservation={invoice} />
      </section>
    </div>
  );
}
