import type { NextRequest } from 'next/server';

import { backendRequest, problem, routeError, routeOk } from '@/lib/backend';

/** Guests open a reservation with its code. POST keeps the code out of URLs and logs. */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as { accessCode?: string } | null;
    if (!body?.accessCode) {
      return routeError(problem(400, 'Permintaan tidak valid', 'Kode reservasi wajib diisi.'));
    }
    const data = await backendRequest('/reservations/track', {
      method: 'POST',
      body: JSON.stringify({ accessCode: body.accessCode }),
    });
    return routeOk(data);
  } catch (error) {
    return routeError(error);
  }
}
