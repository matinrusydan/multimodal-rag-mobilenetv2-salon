import type { NextRequest } from 'next/server';

import { backendRequest, problem, routeError, routeOk } from '@/lib/backend';
import { getSession } from '@/lib/web-session';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return routeError(problem(401, 'Tidak terautentikasi', 'Silakan masuk terlebih dahulu.'));
    }
    const body = (await request.json().catch(() => null)) as { reservationId?: string } | null;
    if (!body?.reservationId) {
      return routeError(problem(400, 'Permintaan tidak valid', 'ID reservasi wajib diisi.'));
    }
    const data = await backendRequest('/payments/confirm', {
      method: 'POST',
      token: session.token,
      body: JSON.stringify({ reservationId: body.reservationId }),
    });
    return routeOk(data);
  } catch (error) {
    return routeError(error);
  }
}
