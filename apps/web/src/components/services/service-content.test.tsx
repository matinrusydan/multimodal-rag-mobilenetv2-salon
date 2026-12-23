import { cleanup, render, screen } from '@testing-library/react';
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

it('membaca satu manfaat per baris', () => {
  expect(parseBenefits(' Satu \n\nDua\r\nSatu')).toEqual(['Satu', 'Dua']);
});
