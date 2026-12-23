import { Check, X } from 'lucide-react';

import { formatDate } from '@/lib/format';
import { type InvoiceReservation, paymentLabel } from '@/lib/reservation-view';
import { cn } from '@/lib/utils';

type StepState = 'done' | 'now' | 'todo' | 'bad';
type Step = { state: StepState; name: string; text: string };

const STATE_TEXT: Record<StepState, string> = {
  done: 'selesai',
  now: 'berjalan',
  todo: 'belum',
  bad: 'gagal',
};

export function buildSteps(reservation: InvoiceReservation & { createdAt?: string }): Step[] {
  const { payment, status } = reservation;
  const paid = payment?.status === 'paid';
  const rejected = payment?.status === 'failed' || payment?.status === 'expired';
  const confirmed = status === 'confirmed' || status === 'completed';

  const steps: Step[] = [
    {
      state: 'done',
      name: 'Reservasi dibuat',
      text: reservation.createdAt ? formatDate(reservation.createdAt) : reservation.id,
    },
    {
      state: paid ? 'done' : rejected ? 'bad' : 'now',
      name: 'Pembayaran',
      text:
        paid && payment.paidAt
          ? `Lunas, ${formatDate(payment.paidAt)}`
          : paymentLabel(reservation).label,
    },
  ];

  if (status === 'cancelled') {
    return [
      ...steps,
      { state: 'bad', name: 'Reservasi dibatalkan', text: 'Jadwal ini tidak berlaku' },
    ];
  }

  return [
    ...steps,
    {
      state: confirmed ? 'done' : paid ? 'now' : 'todo',
      name: 'Dikonfirmasi salon',
      text: confirmed ? 'Jadwalmu sudah aman' : 'Setelah pembayaran diterima',
    },
    {
      state: status === 'completed' ? 'done' : confirmed ? 'now' : 'todo',
      name: 'Kunjungan',
      text: `${formatDate(reservation.date)}, ${reservation.time} WIB`,
    },
  ];
}

type ReservationStepsProps = {
  reservation: InvoiceReservation & { createdAt?: string };
};

export function ReservationSteps({ reservation }: ReservationStepsProps) {
  return (
    <ol className="resv-steps">
      {buildSteps(reservation).map((step) => (
        <li key={step.name} className={cn('resv-step', `resv-step--${step.state}`)}>
          <span className="resv-step__mark" aria-hidden="true">
            {step.state === 'done' ? <Check size={16} /> : null}
            {step.state === 'bad' ? <X size={16} /> : null}
          </span>
          <div>
            <p className="resv-step__name">
              {step.name}
              <span className="sr-only"> ({STATE_TEXT[step.state]})</span>
            </p>
            <p className="resv-step__text">{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
