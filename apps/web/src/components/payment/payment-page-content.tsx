'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { PaymentInstructions } from '@/components/payment/payment-instructions';
import {
  PaymentMethod,
  type PaymentMethodId,
  paymentMethods,
} from '@/components/payment/payment-method';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { SESSION_KEYS } from '@/lib/constants';
import { formatRupiah } from '@/lib/format';
import { type TienReservation, readSession, writeSession } from '@/lib/session';

type QrisPaymentState = {
  paymentId: string;
  reservationId: string;
  method: string;
  status: string;
  baseAmount: number;
  uniqueCode: number;
  payableAmount: number;
  amount: number;
  qrisPayload: string | null;
  qrDataUrl: string | null;
  nmid: string;
  merchantName: string;
  confirmedAt: string | null;
  paidAt: string | null;
  rejectionReason: string | null;
  telegramNotified?: boolean;
};

const STATUS_BADGE: Record<
  string,
  { label: string; tone: 'rose' | 'amber' | 'success' | 'neutral' }
> = {
  pending: { label: 'Menunggu Pembayaran', tone: 'neutral' },
  awaiting_verification: { label: 'Menunggu Verifikasi Bot Telegram', tone: 'amber' },
  paid: { label: 'Lunas Terverifikasi', tone: 'success' },
  failed: { label: 'Ditolak / Perlu Konfirmasi Ulang', tone: 'rose' },
  expired: { label: 'Kedaluwarsa', tone: 'rose' },
};

export function PaymentPageContent() {
  const router = useRouter();
  const [reservation, setReservation] = useState<TienReservation | null>(null);
  const [method, setMethod] = useState<PaymentMethodId>('qris');
  const [qris, setQris] = useState<QrisPaymentState | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoNote, setInfoNote] = useState('');
  const redirectedRef = useRef(false);

  useEffect(() => {
    setReservation(readSession<TienReservation>(SESSION_KEYS.reservation));
  }, []);

  const selectedMethod = useMemo(
    () => paymentMethods.find((item) => item.id === method) ?? paymentMethods[0],
    [method],
  );

  const finalizePaidRedirect = useCallback(
    (payment: QrisPaymentState) => {
      if (redirectedRef.current) return;
      redirectedRef.current = true;
      writeSession(SESSION_KEYS.payment, {
        id: payment.paymentId,
        method,
        methodLabel: selectedMethod.label,
        status: 'paid',
        amount: payment.payableAmount || payment.amount,
        paidAt: payment.paidAt ?? new Date().toISOString(),
      });
      router.push('/reservation/success');
    },
    [method, router, selectedMethod.label],
  );

  const initQris = useCallback(
    async (reservationId: string) => {
      setLoadingQr(true);
      setError('');
      try {
        const res = await fetch('/api/payments/qris', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ reservationId }),
        });
        const body = (await res.json().catch(() => null)) as {
          data?: QrisPaymentState;
          detail?: string;
          title?: string;
        } | null;

        if (!res.ok || !body?.data) {
          setError(body?.detail ?? body?.title ?? 'Gagal memuat data QRIS pembayaran.');
          return;
        }
        setQris(body.data);
        if (body.data.status === 'paid') {
          finalizePaidRedirect(body.data);
        }
      } catch {
        setError('Terjadi kesalahan jaringan saat menyiapkan QRIS.');
      } finally {
        setLoadingQr(false);
      }
    },
    [finalizePaidRedirect],
  );

  useEffect(() => {
    if (!reservation?.id) return;
    void initQris(reservation.id);
  }, [initQris, reservation?.id]);

  const checkStatus = useCallback(
    async (reservationId: string) => {
      try {
        const res = await fetch(`/api/payments/status/${encodeURIComponent(reservationId)}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as { data?: QrisPaymentState } | null;
        if (!body?.data) return;
        const statusData = body.data;
        setQris((prev) => ({
          ...statusData,
          qrDataUrl: statusData.qrDataUrl ?? prev?.qrDataUrl ?? null,
        }));
        if (statusData.status === 'paid') {
          finalizePaidRedirect(statusData);
        }
      } catch {
        /* abaikan galat polling sementara */
      }
    },
    [finalizePaidRedirect],
  );

  useEffect(() => {
    if (!reservation?.id) return;
    if (!qris || (qris.status !== 'pending' && qris.status !== 'awaiting_verification')) return;
    const timer = window.setInterval(() => {
      void checkStatus(reservation.id);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [checkStatus, qris, reservation?.id]);

  if (!reservation) {
    return <LoadingSpinner label="Membaca invoice..." />;
  }

  const handleConfirmPayment = async () => {
    setError('');
    setInfoNote('');
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/payments/confirm', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reservationId: reservation.id }),
      });
      const body = (await res.json().catch(() => null)) as {
        data?: QrisPaymentState;
        detail?: string;
        title?: string;
      } | null;

      if (!res.ok || !body?.data) {
        setError(body?.detail ?? body?.title ?? 'Gagal mengirim konfirmasi pembayaran.');
        return;
      }

      setQris(body.data);
      if (body.data.status === 'paid') {
        finalizePaidRedirect(body.data);
        return;
      }
      setInfoNote(
        body.data.telegramNotified
          ? 'Konfirmasi pembayaran terkirim ke Bot Telegram Admin TIEN SALON. Menunggu persetujuan...'
          : 'Konfirmasi pembayaran tercatat dan siap diverifikasi oleh admin TIEN SALON.',
      );
    } catch {
      setError('Terjadi kesalahan jaringan. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const statusMeta = STATUS_BADGE[qris?.status ?? 'pending'] ?? STATUS_BADGE.pending;
  const isAwaiting = qris?.status === 'awaiting_verification';

  return (
    <section className="payment-page">
      <div className="payment-page__banner flex flex-wrap items-center gap-2">
        <Badge tone="amber">QRIS STATIS TIEN SALON • VERIFIKASI BOT TELEGRAM</Badge>
        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
      </div>
      <div className="payment-page__summary">
        <span>Invoice</span>
        <strong>{reservation.id}</strong>
        {qris?.paymentId ? (
          <>
            <span>Kode Pembayaran</span>
            <strong>{qris.paymentId}</strong>
          </>
        ) : null}
        <span>Subtotal Layanan</span>
        <strong>{formatRupiah(qris?.baseAmount ?? reservation.total)}</strong>
        {qris?.uniqueCode ? (
          <>
            <span>Kode Unik QRIS</span>
            <strong>+{qris.uniqueCode}</strong>
          </>
        ) : null}
        <span>Total Transfer QRIS</span>
        <strong>{formatRupiah(qris?.payableAmount ?? reservation.total)}</strong>
      </div>
      <PaymentMethod
        selected={method}
        onSelect={setMethod}
        qrDataUrl={qris?.qrDataUrl}
        loadingQr={loadingQr}
        nmid={qris?.nmid}
        merchantName={qris?.merchantName}
        payableAmount={qris?.payableAmount}
        uniqueCode={qris?.uniqueCode}
      />
      <PaymentInstructions method={method} />
      {infoNote || isAwaiting ? (
        <output className="block rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {infoNote ||
            'Konfirmasi pembayaran sudah dikirim ke Bot Telegram Admin TIEN SALON. Halaman ini otomatis memeriksa persetujuan setiap 3 detik.'}
        </output>
      ) : null}
      {qris?.status === 'failed' && qris.rejectionReason ? (
        <p className="text-red-500 text-sm font-semibold">{qris.rejectionReason}</p>
      ) : null}
      {error ? <p className="text-red-500 text-sm font-semibold">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={handleConfirmPayment} disabled={isSubmitting || isAwaiting}>
          {isSubmitting
            ? 'Mengirim Konfirmasi...'
            : isAwaiting
              ? 'Menunggu Verifikasi Admin (Telegram)...'
              : 'Konfirmasi Pembayaran'}
        </Button>
        {isAwaiting ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => void checkStatus(reservation.id)}
          >
            Periksa Status Sekarang
          </Button>
        ) : null}
      </div>
    </section>
  );
}
