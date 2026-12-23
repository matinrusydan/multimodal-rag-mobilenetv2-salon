import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { InvoiceReservation } from '@/lib/reservation-view';
import { SaveInvoiceModal } from './save-invoice-modal';

const reservation: InvoiceReservation = {
  id: 'INV-20270110-001',
  userId: null,
  accessCode: 'TS-3HRW-9PCT',
  customerName: 'Contoh Tamu',
  items: [{ serviceId: 1, serviceName: 'Haircut', price: 50000 }],
  total: 50000,
  date: '2027-01-10',
  time: '10:00',
  status: 'pending',
  payment: null,
};

describe('SaveInvoiceModal', () => {
  it('menahan tamu sampai kodenya disalin', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(
      <SaveInvoiceModal
        reservation={reservation}
        open
        required
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    const next = screen.getByRole('button', { name: 'Lanjut' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Tutup' })).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Salin kode' }));
    await waitFor(() => expect(next.disabled).toBe(false));
    expect(writeText).toHaveBeenCalledWith('TS-3HRW-9PCT');
    expect(onSaved).toHaveBeenCalledOnce();
    fireEvent.click(next);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
