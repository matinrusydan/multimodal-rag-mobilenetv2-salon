import { describe, expect, it } from 'vitest';

import { getActiveSocialLinks, normalizeSocialLinks } from './salon-info';

describe('socialLinks isActive helpers', () => {
  it('menyembunyikan total kanal dengan isActive false dan mempertahankan kanal aktif', () => {
    const normalized = normalizeSocialLinks([
      {
        platform: 'Instagram',
        url: 'https://instagram.com/tien',
        icon: 'Instagram',
        isActive: true,
      },
      { platform: 'Facebook', url: 'https://facebook.com/tien', icon: 'Facebook', isActive: false },
      { platform: 'TikTok', url: 'https://tiktok.com/@tien', icon: 'TikTok' },
      { platform: 'WhatsApp', url: '', icon: 'WhatsApp', isActive: true },
    ]);

    expect(normalized.map((item) => [item.platform, item.isActive])).toEqual([
      ['Instagram', true],
      ['Facebook', false],
      ['TikTok', true],
      ['WhatsApp', true],
    ]);

    const active = getActiveSocialLinks(normalized);
    expect(active.map((item) => item.platform)).toEqual(['Instagram', 'TikTok']);
  });

  it('mempertahankan array kosong saat semua kanal dihapus oleh admin', () => {
    expect(normalizeSocialLinks([])).toEqual([]);
    expect(getActiveSocialLinks([])).toEqual([]);
  });
});
