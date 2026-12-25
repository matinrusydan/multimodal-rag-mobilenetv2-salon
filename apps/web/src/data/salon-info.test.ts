import { describe, expect, it } from 'vitest';

import {
  getActiveSocialLinks,
  mergeSalonInfo,
  normalizeSocialLinks,
  salonInfo,
} from './salon-info';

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

  it('mengganti placeholder lama dengan data resmi Google Maps sambil mempertahankan input kustom admin', () => {
    const fromLegacy = mergeSalonInfo({
      address: 'Kp. Pukes Jl. Raya Rajapolah, Kab. Tasikmalaya, Jawa Barat 46153',
      phone: '+62 812-3456-7890',
      email: 'hello@tiensalon.com',
      operatingHours: [
        { days: 'Senin-Jumat', hours: '08.00-20.00' },
        { days: 'Sabtu-Minggu', hours: '09.00-18.00' },
      ],
    });
    expect(fromLegacy.address).toContain('46155');
    expect(fromLegacy.phone).toBe('+62 813-2166-1545');
    expect(fromLegacy.email).toBe('hello@tiensalon.my.id');
    expect(fromLegacy.operatingHours).toEqual([{ days: 'Setiap hari', hours: '06.00-22.00' }]);
    expect(getActiveSocialLinks(fromLegacy.socialLinks).map((item) => item.platform)).toEqual([
      'WhatsApp',
    ]);

    const fromCustom = mergeSalonInfo({
      address: 'Jl. Merdeka No. 10, Kota Bandung 40111',
      phone: '+62 811-2233-4455',
      email: 'cs@tiensalon.my.id',
      operatingHours: [{ days: 'Senin-Sabtu', hours: '09.00-21.00' }],
    });
    expect(fromCustom.address).toBe('Jl. Merdeka No. 10, Kota Bandung 40111');
    expect(fromCustom.phone).toBe('+62 811-2233-4455');
    expect(fromCustom.email).toBe('cs@tiensalon.my.id');
    expect(fromCustom.operatingHours).toEqual([{ days: 'Senin-Sabtu', hours: '09.00-21.00' }]);
    expect(salonInfo.phone).toBe('+62 813-2166-1545');
  });

  it('merapikan pengelompokan nomor ponsel tanpa mengubah angkanya', () => {
    const phone = (value: string) => mergeSalonInfo({ phone: value }).phone;
    expect(phone('+62 8132-1661-545')).toBe('+62 813-2166-1545');
    expect(phone('081321661545')).toBe('+62 813-2166-1545');
    expect(phone('(0265) 123456')).toBe('(0265) 123456');
  });

  it('mengganti angka bawaan lama, menghormati angka sendiri, dan menyembunyikan jumlah pelanggan serta layanan', () => {
    const stats = (value: string) => [
      { label: 'Pelanggan Puas', value: '500+' },
      { label: 'Tahun Pengalaman', value },
      { label: 'Layanan', value: '20+' },
    ];
    const shown = (value: string) => mergeSalonInfo({ stats: stats(value) }).stats;
    expect(shown('5').map((item) => item.value)).toEqual(['10+']);
    expect(shown('12').map((item) => item.value)).toEqual(['12']);
    expect(mergeSalonInfo({ stats: stats('5').slice(0, 1) }).stats).toEqual(salonInfo.stats);
  });
});
