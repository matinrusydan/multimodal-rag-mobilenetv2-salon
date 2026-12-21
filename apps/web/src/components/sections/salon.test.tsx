import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { services } from '@/data/services';
import { ServiceGrid } from '@/components/services/service-grid';
import { Testimonials } from './testimonials';

afterEach(cleanup);

it('menampilkan tiga ulasan bintang lima dan menyiapkan ulasan tanpa mengirimnya', () => {
  render(<Testimonials />);
  expect(screen.getAllByRole('article')).toHaveLength(3);
  expect(screen.getAllByLabelText('Rating 5 dari 5')).toHaveLength(3);
  expect(screen.getByRole('link', { name: /Lihat semua ulasan/ })).toHaveAttribute(
    'href',
    expect.stringContaining('google.com/maps/place/Tien+Salon'),
  );
  fireEvent.change(screen.getByLabelText('Nama'), { target: { value: 'Uji' } });
  fireEvent.click(screen.getByLabelText('4 bintang'));
  fireEvent.change(screen.getByLabelText('Ulasan'), { target: { value: 'Isi pratinjau' } });
  fireEvent.click(screen.getByText('Pratinjau'));
  expect(screen.getByText(/Isi pratinjau/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Edit'));
  expect(screen.getByLabelText('Ulasan')).toHaveValue('Isi pratinjau');
});

it('menampilkan master kategori kosong dan mengembalikan daftar saat memilih semua layanan', () => {
  const categories = ['Kategori baru', 'Potong', 'Spa', 'Pewarnaan', 'Penataan'];
  render(<ServiceGrid services={[{ ...services[0], category: 'Spa' }]} categories={categories} />);
  fireEvent.click(screen.getByLabelText('Kategori, Semua layanan'));
  fireEvent.click(screen.getByRole('button', { name: 'Kategori baru' }));
  expect(screen.getByText('Belum ada layanan di kategori ini.')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Kategori, Kategori baru'));
  fireEvent.click(screen.getByRole('button', { name: 'Semua layanan' }));
  expect(screen.getByText(services[0].name)).toBeInTheDocument();
});
