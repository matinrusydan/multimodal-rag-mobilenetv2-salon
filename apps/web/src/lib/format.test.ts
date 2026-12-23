import { describe, expect, it } from 'vitest';

import {
  formatCalendarDay,
  formatDuration,
  getTomorrowInputValue,
  getUpcomingDates,
} from './format';

describe('tanggal reservasi', () => {
  it('menghitung besok menurut WIB, juga lewat tengah malam', () => {
    // 00.30 WIB on 24 December is still 23 December in UTC.
    expect(getTomorrowInputValue(new Date('2026-12-23T17:30:00Z'))).toBe('2026-12-25');
    expect(getTomorrowInputValue(new Date('2026-12-23T16:30:00Z'))).toBe('2026-12-24');
  });

  it('melanjutkan tanggal melewati akhir tahun', () => {
    expect(getUpcomingDates(3, new Date('2026-12-30T05:00:00Z'))).toEqual([
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('menulis hari dan durasi dalam bahasa Indonesia', () => {
    expect(formatCalendarDay('2026-12-24', { weekday: 'long' })).toBe('Kamis');
    expect([60, 90, 55].map(formatDuration)).toEqual(['1 jam', '1 jam 30 menit', '55 menit']);
  });
});
