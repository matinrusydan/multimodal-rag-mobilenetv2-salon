import type { NextRequest } from 'next/server';

import { backendRequest, routeError, routeOk } from '@/lib/backend';

export async function GET(request: NextRequest) {
  try {
    const data = await backendRequest('/telegram/webhook', {
      method: 'GET',
      headers: {
        'x-telegram-bot-api-secret-token':
          request.headers.get('x-telegram-bot-api-secret-token') ?? '',
        'x-telegram-admin-id': request.headers.get('x-telegram-admin-id') ?? '',
      },
    });
    return routeOk(data);
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const secretHeader = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
    const data = await backendRequest('/telegram/webhook', {
      method: 'POST',
      headers: {
        'x-telegram-bot-api-secret-token': secretHeader,
      },
      body: rawBody,
    });
    return routeOk(data);
  } catch (error) {
    return routeError(error);
  }
}
