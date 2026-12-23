import type { Reservation } from '@rag-salon/shared-types';

import { SESSION_KEYS } from '@/lib/constants';
import { clearReservationFlow, writeSession } from '@/lib/session';

/** The part of a reservation needed to show or print its invoice. */
export type InvoiceReservation = Pick<
  Reservation,
  | 'id'
  | 'userId'
  | 'accessCode'
  | 'customerName'
  | 'date'
  | 'time'
  | 'items'
  | 'total'
  | 'status'
  | 'payment'
>;

export type Tone = 'ok' | 'wait' | 'bad';

export const BOOKING_LABEL: Record<Reservation['status'], string> = {
  pending: 'Menunggu konfirmasi',
  confirmed: 'Dikonfirmasi',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

const PAYMENT_LABEL: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Belum dibayar', tone: 'wait' },
  awaiting_verification: { label: 'Sedang dicek', tone: 'wait' },
  paid: { label: 'Lunas', tone: 'ok' },
  failed: { label: 'Ditolak', tone: 'bad' },
  expired: { label: 'Kedaluwarsa', tone: 'bad' },
};

export function paymentLabel(reservation: InvoiceReservation): { label: string; tone: Tone } {
  return PAYMENT_LABEL[reservation.payment?.status ?? 'pending'] ?? PAYMENT_LABEL.pending;
}

export function payableTotal(reservation: InvoiceReservation): number {
  return reservation.payment?.amount || reservation.total;
}

export function serviceNames(reservation: InvoiceReservation): string {
  return reservation.items.map((item) => item.serviceName).join(', ');
}

export function canPay({ status, payment }: InvoiceReservation): boolean {
  const open = status === 'pending' || status === 'confirmed';
  return open && payment?.status !== 'paid' && payment?.status !== 'awaiting_verification';
}

export function isUpcoming(reservation: InvoiceReservation, now = new Date()): boolean {
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
  const open = reservation.status === 'pending' || reservation.status === 'confirmed';
  return open && reservation.date >= today;
}

/** Puts an existing reservation back into the payment flow. */
export function resumePayment(reservation: InvoiceReservation): void {
  clearReservationFlow();
  writeSession(SESSION_KEYS.reservation, {
    ...reservation,
    customerName: reservation.customerName ?? '',
    email: '',
    phone: '',
    codeSaved: true,
  });
}
