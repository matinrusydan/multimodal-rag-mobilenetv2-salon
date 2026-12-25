import { cleanup, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';

import { parseBenefits } from '@/components/admin/services-manager';
import { FeaturedServices } from '@/components/sections/featured-services';
import { getServiceBySlug, getServices } from '@/lib/catalog';
import { ServiceDetail } from './service-detail';

const backend = vi.hoisted(() => ({ backendRequest: vi.fn() }));
vi.mock('@/lib/backend', () => backend);
vi.mock('next/navigation', () => ({ useRouter: () => ({}), useSearchParams: () => new Map() }));

afterEach(cleanup);

const row = {
  id: 9,
  name: 'Potong Baru',
  slug: 'precision-haircut',
  price: 45000,
  durationMin: 40,
  description: 'Deskripsi dari admin.',
};

it('isi halaman layanan sepenuhnya dari database, bukan dari slug bawaan', async () => {
  backend.backendRequest.mockResolvedValue([{ ...row, benefits: ['Poin admin'] }]);
  const service = await getServiceBySlug('precision-haircut');
  expect(service).toMatchObject({ isFeatured: false, shortDescription: row.description });
  render(<ServiceDetail service={service} />);
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Poin admin']);
});

it('tanpa manfaat, daftarnya tidak ditampilkan', async () => {
  backend.backendRequest.mockResolvedValue([row]);
  render(<ServiceDetail service={await getServiceBySlug(row.slug)} />);
  expect(screen.queryByRole('list')).toBeNull();
});

it('layanan yang sudah dihapus tidak ditemukan, gangguan server bukan berarti dihapus', async () => {
  backend.backendRequest.mockResolvedValue([row]);
  expect(await getServiceBySlug('scalp-detox-therapy')).toBeUndefined();
  backend.backendRequest.mockRejectedValue(new Error('down'));
  await expect(getServiceBySlug(row.slug)).rejects.toThrow();
});

it('saat server terganggu, beranda tidak menampilkan harga lama', async () => {
  backend.backendRequest.mockRejectedValue(new Error('down'));
  const { container } = render(<FeaturedServices services={await getServices()} />);
  expect(container).toBeEmptyDOMElement();
});

it('kartu beranda memuat link ke halaman layanan dan ke reservasi sejak dari server', async () => {
  backend.backendRequest.mockResolvedValue([row]);
  const html = renderToString(<FeaturedServices services={await getServices()} />);
  expect(html).toContain('href="/services/precision-haircut"');
  expect(html).toContain('href="/reservation?service=precision-haircut"');
});

it('judul memuat kata yang dicari orang, dan panduan hanya muncul untuk kategori yang punya', async () => {
  backend.backendRequest.mockResolvedValue([{ ...row, category: 'Haircut' }]);
  const { rerender } = render(<ServiceDetail service={await getServiceBySlug(row.slug)} />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Potong Baru Potong Rambut di Rajapolah',
  );
  expect(screen.getByRole('region', { name: 'Panduan Potong Baru' })).toBeInTheDocument();
  expect(screen.getByText(/Sudah termasuk keramas dan blow/)).toBeInTheDocument();

  backend.backendRequest.mockResolvedValue([{ ...row, category: 'Kategori baru' }]);
  rerender(<ServiceDetail service={await getServiceBySlug(row.slug)} />);
  expect(screen.queryByRole('region')).toBeNull();
  expect(screen.queryByText(/Sudah termasuk/)).toBeNull();
});

it('membaca satu manfaat per baris', () => {
  expect(parseBenefits(' Satu \n\nDua\r\nSatu')).toEqual(['Satu', 'Dua']);
});
