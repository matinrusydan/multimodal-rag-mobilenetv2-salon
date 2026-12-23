import type { NextRequest } from 'next/server';

import { backendRequest, problem, routeError, routeOk } from '@/lib/backend';
import { getSession } from '@/lib/web-session';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      reservationId?: string;
      accessCode?: string;
    } | null;
    if (body?.accessCode) {
      const data = await backendRequest('/payments/guest/confirm', {
        method: 'POST',
        body: JSON.stringify({ accessCode: body.accessCode }),
      });
      return routeOk(data);
    }
    const session = await getSession();
    if (!session) {
      return routeError(problem(401, 'Tidak terautentikasi', 'Silakan masuk terlebih dahulu.'));
    }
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
