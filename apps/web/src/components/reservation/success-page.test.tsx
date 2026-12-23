import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SuccessPage } from './success-page';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const booking = {
  id: 'INV-ASLI',
  userId: null,
  accessCode: 'TS-AAAA-3333',
  items: [{ serviceId: 1, serviceName: 'Haircut', price: 40000 }],
  total: 40000,
  date: '2026-12-30',
  time: '10:00',
  status: 'confirmed',
};
/** Same shape as the API: POST /reservations/track returns { reservation, payment }. */
const tracked = (payment: object) => ({
  reservation: { ...booking, payment },
  payment: { paymentId: 'PAY-1', reservationId: booking.id, ...payment },
});
const answer = (data: unknown, status = 200) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data }, { status })));

beforeEach(() => {
  vi.clearAllMocks();
  // Everything in browser storage can be edited by the visitor.
  sessionStorage.setItem(
    'tien_reservation',
    JSON.stringify({ ...booking, id: 'INV-PALSU', total: 1 }),
  );
  sessionStorage.setItem('tien_payment', JSON.stringify({ status: 'paid', amount: 1 }));
});

describe('halaman sukses', () => {
  it.each(['pending', 'awaiting_verification', 'failed'])(
    'status %s dikembalikan ke pembayaran walaupun browser bilang lunas',
    async (status) => {
      answer(tracked({ status, amount: 40123 }));
      render(<SuccessPage />);
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/payment'));
      expect(screen.queryByText(/Reservasi Berhasil/)).toBeNull();
    },
  );

  it('kode yang tidak ada tidak menampilkan apa pun', async () => {
    answer(null, 404);
    render(<SuccessPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/reservation'));
    expect(screen.queryByText(/Reservasi Berhasil/)).toBeNull();
  });

  it('lunas memakai data server, bukan data browser', async () => {
    answer(tracked({ status: 'paid', amount: 40123, uniqueCode: 123 }));
    render(<SuccessPage />);
    expect(await screen.findByText(/Reservasi Berhasil/)).toBeTruthy();
    expect(screen.getByText('INV-ASLI')).toBeTruthy();
    expect(screen.queryByText('INV-PALSU')).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('akun yang login tanpa kode memakai daftar reservasinya', async () => {
    const { accessCode: _, ...own } = booking;
    sessionStorage.setItem('tien_reservation', JSON.stringify({ ...own, userId: 7 }));
    answer([
      { ...own, id: 'INV-LAIN', payment: { status: 'pending', amount: 1 } },
      { ...own, userId: 7, payment: { status: 'paid', amount: 40123 } },
    ]);
    render(<SuccessPage />);
    expect(await screen.findByText('INV-ASLI')).toBeTruthy();
  });

  it('server bermasalah tidak dianggap lunas', async () => {
    answer(null, 500);
    render(<SuccessPage />);
    expect(await screen.findByText('Coba lagi')).toBeTruthy();
  });
});
