import { describe, expect, it } from 'vitest';

import { groupReservations } from '@/components/reservation/reservation-history';
import { buildSteps } from '@/components/reservation/reservation-steps';
import type { Reservation } from '@rag-salon/shared-types';
import { canPay, isUpcoming, payableTotal, paymentLabel } from './reservation-view';

const base: Reservation = {
  id: 'INV-20270110-001',
  userId: null,
  accessCode: 'TS-3HRW-9PCT',
  customerName: 'Contoh Tamu',
  items: [{ serviceId: 1, serviceName: 'Haircut', price: 50000 }],
  total: 50000,
  date: '2027-01-10',
  time: '10:00',
  status: 'pending',
  createdAt: '2027-01-04T02:00:00Z',
  payment: null,
};
const now = new Date('2027-01-05T03:00:00Z');
const pay = (status: 'pending' | 'awaiting_verification' | 'paid' | 'failed') => ({
  status,
  amount: 50123,
  uniqueCode: 123,
  paidAt: status === 'paid' ? '2027-01-05T02:00:00Z' : null,
  rejectionReason: null,
});

describe('reservation view', () => {
  it('menawarkan pembayaran hanya saat memang masih bisa dibayar', () => {
    expect(canPay(base)).toBe(true);
    expect(canPay({ ...base, payment: pay('failed') })).toBe(true);
    expect(canPay({ ...base, payment: pay('awaiting_verification') })).toBe(false);
    expect(canPay({ ...base, payment: pay('paid') })).toBe(false);
    expect(canPay({ ...base, status: 'cancelled' })).toBe(false);
  });

  it('memakai nominal QRIS bila sudah ada', () => {
    expect(payableTotal(base)).toBe(50000);
    expect(payableTotal({ ...base, payment: pay('pending') })).toBe(50123);
    expect(paymentLabel(base).label).toBe('Belum dibayar');
  });

  it('memisahkan jadwal akan datang (terdekat dulu) dan yang sudah lewat', () => {
    const groups = groupReservations(
      [
        { ...base, id: 'jauh', date: '2027-02-01' },
        { ...base, id: 'dekat', date: '2027-01-06' },
        { ...base, id: 'batal', date: '2027-01-20', status: 'cancelled' },
        { ...base, id: 'lama', date: '2026-11-02', status: 'completed' },
      ],
      now,
    );
    expect(groups.map((g) => [g.title, g.items.map((i) => i.id)])).toEqual([
      ['Akan datang', ['dekat', 'jauh']],
      ['Sudah lewat, 2027', ['batal']],
      ['Sudah lewat, 2026', ['lama']],
    ]);
    expect(isUpcoming({ ...base, date: '2027-01-05' }, now)).toBe(true);
  });

  it('menyusun tahap sesuai status', () => {
    const states = (r: Reservation) => buildSteps(r).map((s) => s.state);
    expect(states(base)).toEqual(['done', 'now', 'todo', 'todo']);
    expect(states({ ...base, status: 'confirmed', payment: pay('paid') })).toEqual([
      'done',
      'done',
      'done',
      'now',
    ]);
    expect(states({ ...base, status: 'cancelled' }).at(-1)).toBe('bad');
  });
});
