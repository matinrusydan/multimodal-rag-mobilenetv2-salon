import type { Service } from '@rag-salon/shared-types';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ReservationForm } from './reservation-form';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));

const services = [
  { id: 1, slug: 'potong', name: 'Potong Uji', price: 45000, durationMin: 40 },
  { id: 2, slug: 'spa', name: 'Spa Uji', price: 90000, durationMin: 60 },
] as Service[];

const catalogCalls = () =>
  vi.mocked(fetch).mock.calls.filter(([url]) => url === '/api/services').length;

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/reservation');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/services'
        ? Response.json({ ok: true, data: services })
        : new Response(null, { status: 401 }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('nama, harga, dan durasi layanan sudah ada di HTML dari server, dan form belum bisa dikirim', () => {
  const html = renderToString(<ReservationForm initialServices={services} />);
  for (const text of ['Potong Uji', '45.000', '40 menit', 'Spa Uji', '1 jam'])
    expect(html).toContain(text);
  expect(html).not.toContain('Memuat katalog');
  expect(html).toMatch(/<form[^>]* inert/);
});

it('memilih layanan dari link tanpa memuat katalog lagi', async () => {
  window.history.replaceState(null, '', '/reservation?service=spa');
  render(<ReservationForm initialServices={services} />);
  expect(await screen.findByRole('checkbox', { name: /Spa Uji/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Potong Uji/ })).not.toBeChecked();
  expect(document.querySelector('form')).not.toHaveAttribute('inert');
  expect(catalogCalls()).toBe(0);
});

it('memuat katalog di browser saat server tidak bisa mengirimnya', async () => {
  window.history.replaceState(null, '', '/reservation?service=potong');
  render(<ReservationForm />);
  await waitFor(() => expect(screen.getByRole('checkbox', { name: /Potong Uji/ })).toBeChecked());
  expect(catalogCalls()).toBe(1);
});
