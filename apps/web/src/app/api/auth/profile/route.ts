import type { User } from '@rag-salon/shared-types';
import type { NextRequest } from 'next/server';

import { backendRequest, problem, routeError, routeOk } from '@/lib/backend';
import { getSession, mapSessionUser, setSession } from '@/lib/web-session';

async function forward(path: string, init: { method?: string; body?: string } = {}) {
  try {
    const session = await getSession();
    if (!session) {
      return routeError(problem(401, 'Tidak terautentikasi', 'Silakan masuk terlebih dahulu.'));
    }
    const user = await backendRequest<User>(path, { ...init, token: session.token });
    // Keeps the header and the booking form in step with the saved profile.
    await setSession({ token: session.token, user: mapSessionUser(user) });
    return routeOk({
      name: user.name,
      username: user.username ?? null,
      email: user.email,
      phone: user.phone ?? null,
      createdAt: user.createdAt,
    });
  } catch (error) {
    return routeError(error);
  }
}

export async function GET() {
  return forward('/auth/session');
}

export async function PUT(request: NextRequest) {
  return forward('/auth/profile', { method: 'PUT', body: await request.text() });
}
