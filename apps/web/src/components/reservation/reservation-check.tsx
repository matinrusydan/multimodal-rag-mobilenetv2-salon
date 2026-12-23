'use client';

import type { Reservation } from '@rag-salon/shared-types';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';

import { InvoicePaper } from '@/components/reservation/invoice-paper';
import { ReservationActions } from '@/components/reservation/reservation-actions';
import { ReservationSteps } from '@/components/reservation/reservation-steps';
import { Button } from '@/components/ui/button';
import { serviceNames } from '@/lib/reservation-view';
import { useSalonInfo } from '@/lib/use-salon-info';

export function ReservationCheck() {
  const salonInfo = useSalonInfo();
  const whatsapp = salonInfo.socialLinks.find((link) => link.platform === 'WhatsApp' && link.url);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (reservation) resultRef.current?.focus();
  }, [reservation]);

  const fail = (message: string) => {
    setError(message);
    inputRef.current?.focus();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setReservation(null);
    if (!code.trim()) {
      fail('Masukkan kode reservasi.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/reservations/track', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accessCode: code }),
      });
      const body = (await res.json().catch(() => null)) as {
        data?: { reservation: Reservation };
        detail?: string;
        title?: string;
      } | null;
      if (res.status === 404 || res.status === 400) {
        fail('Kode tidak ditemukan. Periksa lagi hurufnya.');
        return;
      }
      if (!res.ok || !body?.data) {
        fail(body?.detail ?? body?.title ?? 'Reservasi belum bisa dimuat. Coba lagi.');
        return;
      }
      setReservation(body.data.reservation);
      setCode(body.data.reservation.accessCode ?? code);
    } catch {
      fail('Terjadi kesalahan jaringan. Silakan coba lagi.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <form className="resv-lookup" onSubmit={handleSubmit} noValidate>
        <label htmlFor="access-code">Kode reservasi</label>
        <div className="resv-lookup__row">
          <input
            ref={inputRef}
            id="access-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="TS-XXXX-XXXX"
            aria-invalid={Boolean(error)}
            aria-describedby="access-code-error"
          />
          <Button type="submit" disabled={isLoading}>
            {isLoading ? 'Mengecek...' : 'Cek'}
          </Button>
        </div>
        <p className="resv-lookup__error" id="access-code-error" role="alert">
          {error}
        </p>
        <p className="resv-lookup__help">
          Kodenya ada di invoice yang kamu simpan. Kalau hilang,{' '}
          {whatsapp ? (
            <a href={whatsapp.url} target="_blank" rel="noopener noreferrer">
              hubungi kami lewat WhatsApp
            </a>
          ) : (
            <a href="/contact">hubungi kami</a>
          )}
          .
        </p>
      </form>
      {reservation ? (
        <div className="resv-split resv-found">
          <section>
            <h2 ref={resultRef} tabIndex={-1}>
              {serviceNames(reservation)}
            </h2>
            <ReservationSteps reservation={reservation} />
            <ReservationActions reservation={reservation} />
          </section>
          <InvoicePaper reservation={reservation} />
        </div>
      ) : null}
    </>
  );
}
