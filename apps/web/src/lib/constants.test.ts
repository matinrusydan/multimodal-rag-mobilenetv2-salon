import { CreateGuestReservationRequestSchema } from '@rag-salon/shared-types';
import { describe, expect, it } from 'vitest';
import { JAM_OPTIONS } from './constants';

describe('JAM_OPTIONS', () => {
  const accepts = (time: string) =>
    CreateGuestReservationRequestSchema.shape.time.safeParse(time).success;

  it('setiap jam di formulir diterima server, sedangkan jam tutup ditolak', () => {
    expect(JAM_OPTIONS.filter((time) => !accepts(time))).toEqual([]);
    expect(['05:00', '22:00', '23:00'].filter(accepts)).toEqual([]);
  });
});
