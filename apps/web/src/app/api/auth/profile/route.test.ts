// @vitest-environment node
import type { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock('@/lib/web-session', async (original) => ({
  ...(await original<typeof import('@/lib/web-session')>()),
  getSession: session.get,
  setSession: session.set,
}));

import { PUT as changePassword } from '../password/route';
import { GET, PUT } from './route';

const user = {
  id: 9,
  name: 'Rani',
  username: 'rani',
  email: 'rani@example.test',
  phone: '081200000000',
  type: 1,
  roles: [{ code: 'CUSTOMER' }],
  permissions: ['reservations.read'],
  createdAt: '2026-12-01T00:00:00.000Z',
};
const backend = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', backend);
  session.get.mockResolvedValue({ token: 'jwt', user: {} });
  backend.mockImplementation(async () => Response.json({ ok: true, data: user }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('/api/auth/profile', () => {
  it('mengembalikan data akun tanpa hak akses', async () => {
    const body = await (await GET()).json();
    expect(body.data).toEqual({
      name: 'Rani',
      username: 'rani',
      email: 'rani@example.test',
      phone: '081200000000',
      createdAt: user.createdAt,
    });
  });

  it('meneruskan perubahan dan memperbarui sesi', async () => {
    const payload = JSON.stringify({ name: 'Rani', username: null, phone: null });
    const request = new Request('http://localhost', { method: 'PUT', body: payload });
    expect((await PUT(request as NextRequest)).status).toBe(200);
    const [url, init] = backend.mock.calls[0];
    expect(url).toMatch(/\/api\/auth\/profile$/);
    expect(init).toMatchObject({ method: 'PUT', body: payload });
    expect(init.headers.authorization).toBe('Bearer jwt');
    expect(session.set.mock.calls[0][0]).toMatchObject({
      token: 'jwt',
      user: { phone: '081200000000', roles: ['CUSTOMER'] },
    });
  });

  it('menolak tanpa login', async () => {
    session.get.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect(backend).not.toHaveBeenCalled();
  });
});

describe('/api/auth/password', () => {
  it('memakai token baru dan tidak mengirimkannya ke browser', async () => {
    backend.mockResolvedValue(Response.json({ ok: true, data: { token: 'jwt-baru', user } }));
    const request = new Request('http://localhost', { method: 'PUT', body: '{}' });
    const res = await changePassword(request as NextRequest);
    expect(session.set.mock.calls[0][0].token).toBe('jwt-baru');
    expect(await res.text()).not.toContain('jwt');
  });

  it('tidak menyentuh sesi kalau password salah', async () => {
    backend.mockResolvedValue(
      Response.json({ detail: 'Password saat ini salah' }, { status: 400 }),
    );
    const request = new Request('http://localhost', { method: 'PUT', body: '{}' });
    expect((await changePassword(request as NextRequest)).status).toBe(400);
    expect(session.set).not.toHaveBeenCalled();
  });
});
