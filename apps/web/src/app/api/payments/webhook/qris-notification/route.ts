import { type NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://127.0.0.1:4000';

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const contentType = request.headers.get('content-type') ?? 'application/json';
  const secret = request.headers.get('x-webhook-secret') ?? '';
  const search = request.nextUrl.search ?? '';

  const res = await fetch(`${BACKEND_URL}/api/payments/webhook/qris-notification${search}`, {
    method: 'POST',
    headers: {
      'content-type': contentType,
      ...(secret ? { 'x-webhook-secret': secret } : {}),
    },
    body: rawBody,
    cache: 'no-store',
  });

  const json = await res.json().catch(() => null);
  return NextResponse.json(json, { status: res.status });
}
