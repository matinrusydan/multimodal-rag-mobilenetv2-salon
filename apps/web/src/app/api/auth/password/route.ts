import type { User } from '@rag-salon/shared-types';
import type { NextRequest } from 'next/server';

import { backendRequest, problem, routeError, routeOk } from '@/lib/backend';
import { getSession, mapSessionUser, setSession } from '@/lib/web-session';

export async function PUT(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return routeError(problem(401, 'Tidak terautentikasi', 'Silakan masuk terlebih dahulu.'));
    }
    const { token, user } = await backendRequest<{ token: string; user: User }>('/auth/password', {
      method: 'PUT',
      body: await request.text(),
      token: session.token,
    });
    // The old token no longer works, so this device moves on to the new one.
    await setSession({ token, user: mapSessionUser(user) });
    return routeOk({});
  } catch (error) {
    return routeError(error);
  }
}
