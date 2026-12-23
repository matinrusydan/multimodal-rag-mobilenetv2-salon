'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { SaveInvoiceModal } from '@/components/reservation/save-invoice-modal';
import { Button } from '@/components/ui/button';
import { type InvoiceReservation, canPay, resumePayment } from '@/lib/reservation-view';

type ReservationActionsProps = {
  reservation: InvoiceReservation;
};

/** The next step for one reservation, shared by the code check and the history page. */
export function ReservationActions({ reservation }: ReservationActionsProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const { payment, status } = reservation;
  const payable = canPay(reservation);

  if (status === 'cancelled') {
    return (
      <p className="resv-hint">
        Reservasi ini dibatalkan.{payment?.rejectionReason ? ` ${payment.rejectionReason}` : ''}
      </p>
    );
  }

  return (
    <>
      {payment?.status === 'awaiting_verification' ? (
        <p className="resv-hint">Kami sedang mengecek pembayaranmu.</p>
      ) : null}
      {payment?.status === 'failed' ? (
        <p className="resv-hint">Pembayaranmu ditolak. {payment.rejectionReason}</p>
      ) : null}
      <div className="resv-actions">
        {payable ? (
          <Button
            type="button"
            onClick={() => {
              resumePayment(reservation);
              router.push('/payment');
            }}
          >
            {payment?.status === 'failed' ? 'Bayar ulang' : 'Lanjutkan pembayaran'}
          </Button>
        ) : null}
        <Button
          type="button"
          variant={payable ? 'outline' : 'primary'}
          onClick={() => setSaving(true)}
        >
          Simpan invoice
        </Button>
      </div>
      <SaveInvoiceModal reservation={reservation} open={saving} onClose={() => setSaving(false)} />
    </>
  );
}
