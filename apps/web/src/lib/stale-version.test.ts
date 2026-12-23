import { beforeEach, expect, it, vi } from 'vitest';

import { reloadForNewVersion } from './stale-version';

beforeEach(() => sessionStorage.clear());

it('memuat ulang sekali saja kalau kode versi lama hilang', () => {
  const reload = vi.fn();
  const error = new Error('Failed to load chunk /_next/static/chunks/a.js');
  expect(reloadForNewVersion(error, reload)).toBe(true);
  expect(reloadForNewVersion(error, reload)).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('tidak memuat ulang untuk error lain', () => {
  const reload = vi.fn();
  expect(reloadForNewVersion(new Error('x is undefined'), reload)).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});
