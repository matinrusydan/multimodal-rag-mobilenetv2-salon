import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetSalonInfo = vi.fn();

vi.mock('@/lib/salon-info', () => ({
  getSalonInfo: () => mockGetSalonInfo(),
}));

import { salonInfo } from '@/data/salon-info';
import ConnectPage, { metadata } from './page';

beforeEach(() => {
  mockGetSalonInfo.mockReset();
  mockGetSalonInfo.mockResolvedValue({
    ...salonInfo,
    socialLinks: [
      {
        platform: 'Instagram',
        url: 'https://instagram.com/tiensalonrajapolah',
        icon: 'Instagram',
        isActive: true,
      },
      {
        platform: 'WhatsApp',
        url: 'https://wa.me/6281321661545',
        icon: 'WhatsApp',
        isActive: true,
      },
    ],
  });
});

afterEach(() => {
  cleanup();
});

describe('ConnectPage (/connect)', () => {
  it('menyatakan metadata noindex, nofollow tanpa em dash', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(JSON.stringify(metadata)).not.toContain('\u2014');
  });

  it('menampilkan Instagram di atas Google Maps dengan tautan langsung dan sukarela hanya pada deskripsi', async () => {
    const view = await ConnectPage();
    const { container } = render(view);

    const igHeading = screen.getByRole('heading', {
      level: 2,
      name: /Ikuti Instagram TIEN SALON/i,
    });
    const mapsHeading = screen.getByRole('heading', { level: 2, name: 'Ulasan Google Maps' });
    expect(mapsHeading.textContent).not.toMatch(/sukarela/i);

    const positionRelation = igHeading.compareDocumentPosition(mapsHeading);
    expect(positionRelation & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const igLink = screen.getByRole('link', { name: /Ikuti @tiensalonrajapolah/i });
    expect(igLink).toHaveAttribute('href', 'https://instagram.com/tiensalonrajapolah');
    expect(igLink).toHaveAttribute('target', '_blank');

    const mapsLink = screen.getByRole('link', { name: /Tulis ulasan di Google Maps/i });
    expect(mapsLink).toHaveAttribute('href', 'https://maps.app.goo.gl/ZwnCSDhwy8rb2Z92A');
    expect(mapsLink).toHaveAttribute('target', '_blank');

    expect(screen.getByText(/secara sukarela/i)).toBeInTheDocument();

    const allHrefs = Array.from(container.querySelectorAll('a')).map((el) =>
      el.getAttribute('href'),
    );
    expect(allHrefs).not.toContain('/');
    expect(allHrefs.every((href) => href?.startsWith('https://'))).toBe(true);
    expect(container.textContent).not.toContain('\u2014');
  });

  it('menampilkan status kosong yang jujur saat tautan Instagram dan Google Maps belum tersedia', async () => {
    mockGetSalonInfo.mockResolvedValueOnce({
      ...salonInfo,
      mapUrl: '',
      socialLinks: [
        {
          platform: 'Instagram',
          url: 'https://instagram.com/tiensalonrajapolah',
          icon: 'Instagram',
          isActive: false,
        },
      ],
    });

    const view = await ConnectPage();
    const { container } = render(view);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Tautan Instagram sedang diperbarui oleh pengelola/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Tautan Google Maps sedang diperbarui/i)).toBeInTheDocument();
    expect(container.textContent).not.toContain('\u2014');
  });
});
