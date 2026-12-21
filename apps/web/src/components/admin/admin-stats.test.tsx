import { cleanup, render, screen, within, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { adminRequest } from '@/lib/admin-api';
import { AdminStats } from './admin-stats';

vi.mock('@/lib/admin-api', () => ({ adminRequest: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it('menampilkan dua grafik mingguan beserta semua tanggal tanpa reservasi', async () => {
  vi.mocked(adminRequest).mockResolvedValue([]);
  render(<AdminStats />);
  const income = await screen.findByRole('group', { name: 'Pemasukan layanan' });
  const appointments = screen.getByRole('group', { name: 'Jumlah reservasi' });
  for (const graph of [income, appointments]) {
    const days = within(graph).getAllByRole('button');
    expect(days).toHaveLength(7);
    expect(days.every((button) => button.getAttribute('aria-label')?.endsWith('0'))).toBe(true);
    expect(within(graph).getAllByRole('button', { pressed: true })).toHaveLength(1);
  }
  fireEvent.click(within(income).getAllByRole('button')[0]);
  expect(within(appointments).getAllByRole('button')[0]).toHaveAttribute('aria-pressed', 'true');
});
it('mempertahankan sumbu laporan dan pemilihan rentang saat tidak ada data', async () => {
  vi.mocked(adminRequest)
    .mockResolvedValueOnce({ items: [{ name: 'Hair Spa', isActive: true }] })
    .mockResolvedValueOnce([{ name: 'Perawatan' }])
    .mockResolvedValue([]);
  render(<AdminStats report />);
  await screen.findByRole('group', { name: 'Tren harian' });
  expect((await screen.findByText('Hair Spa')).parentElement).toHaveTextContent(/Rp\s*0/);
  expect(screen.getByText('Perawatan').parentElement).toHaveTextContent(/Rp\s*0/);
  fireEvent.change(screen.getByLabelText('Rentang laporan'), { target: { value: '30' } });
  const chart = await screen.findByRole('group', { name: 'Tren harian' });
  expect(within(chart).getAllByRole('button')).toHaveLength(30);
  expect(screen.getByRole('button', { name: 'Unduh CSV' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Reservasi' }));
  expect(screen.getByText('Belum ada reservasi')).toBeInTheDocument();
});
it('menghitung tren, pembanding, dan peringkat dari reservasi yang sama', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-21T02:00:00Z'));
  const visit = (day: string, status: string, total: number, name: string) => ({
    day,
    status,
    total,
    items: [{ category: 'Rambut', name, price: total }],
  });
  vi.mocked(adminRequest)
    .mockResolvedValueOnce({ items: [] })
    .mockResolvedValueOnce([])
    .mockResolvedValue([
      visit('2026-12-14', 'paid', 50000, 'Spa'),
      visit('2026-12-20', 'paid', 150000, 'Potong'),
      visit('2026-12-21', 'paid', 200000, 'Spa'),
      visit('2026-12-21', 'awaiting_verification', 75000, 'Potong'),
    ]);
  render(<AdminStats report />);
  const trend = await screen.findByRole('group', { name: 'Tren harian' });
  const bars = within(trend).getAllByRole('button');
  expect(bars[6]).toHaveAccessibleName(/21 Des.*200\.000.*50\.000/);
  expect(screen.getAllByText(/350\.000/).length).toBeGreaterThanOrEqual(2);
  expect(screen.getByText(/Tagihan/)).toBeInTheDocument();
  expect(screen.getByText('Spa').parentElement).toHaveTextContent(/200\.000/);
  fireEvent.click(screen.getByRole('button', { name: 'Reservasi' }));
  expect(bars[6]).toHaveAccessibleName(/21 Des.*2.*1$/);
});
it('tidak menampilkan angka nol ketika permintaan gagal', async () => {
  vi.mocked(adminRequest).mockRejectedValue(new Error('offline'));
  render(<AdminStats />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Data belum dapat dimuat');
  expect(screen.queryByRole('group', { name: 'Pemasukan layanan' })).not.toBeInTheDocument();
});
