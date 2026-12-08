import type { NextRequest } from 'next/server';

import { backendRequest, problem, routeError, routeOk } from '@/lib/backend';
import { getSession } from '@/lib/web-session';

type RouteContext = {
  params: Promise<{ code: string }>;
};

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await getSession();
    if (!session) {
      return routeError(problem(401, 'Tidak terautentikasi', 'Silakan masuk terlebih dahulu.'));
    }
    const { code } = await params;
    const data = await backendRequest(`/payments/${encodeURIComponent(code)}`, {
      method: 'GET',
      token: session.token,
    });
    return routeOk(data);
  } catch (error) {
    return routeError(error);
  }
}
