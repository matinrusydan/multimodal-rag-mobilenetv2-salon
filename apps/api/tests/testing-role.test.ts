import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { db } from '../src/config/db';
import { TEST_GUEST_NAME } from '../src/services/TestingService';
import { prepareDb } from './helpers';

const app = createApp();
const date = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const ENDPOINTS = [
  ['get', '/api/testing/status'],
  ['post', '/api/testing/reservations/INV-20270101-001/approve'],
  ['post', '/api/testing/finish'],
] as const;
const auth: Record<string, string> = {};

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  return `Bearer ${res.body.data.token}`;
}
const setMode = (enabled: boolean, who = 'admin') =>
  request(app).put('/api/settings/testing-mode').set('Authorization', auth[who]).send({ enabled });
const status = () => request(app).get('/api/testing/status').set('Authorization', auth.testing);
const guest = (name: string) =>
  request(app)
    .post('/api/reservations/guest')
    .send({ name, phone: '081200000000', serviceIds: [1], date, time: '10:00' });

beforeAll(async () => {
  await prepareDb();
  for (const code of ['TESTING', 'SUPER_ADMIN']) {
    const email = `${code.toLowerCase()}@example.test`;
    const created = await request(app)
      .post('/api/auth/register')
      .send({ name: code, email, password: 'Password123!' });
    const role = await db('roles').where({ code }).first();
    await db('user_roles')
      .where({ user_id: created.body.data.user.id })
      .update({ role_id: role.id });
    if (code === 'SUPER_ADMIN') await db('users').where({ email }).update({ type: 0 });
  }
  auth.testing = await login('testing@example.test');
  auth.superadmin = await login('super_admin@example.test');
  for (const role of ['admin', 'staff', 'customer'])
    auth[role] = await login(`${role}@rag-salon.id`);
});

describe('endpoint /api/testing', () => {
  it('menolak semua role lain walau mode testing aktif', async () => {
    expect((await setMode(true)).body.data.enabled).toBe(true);
    for (const [method, path] of ENDPOINTS) {
      expect((await request(app)[method](path)).status).toBe(401);
      for (const role of ['customer', 'staff', 'admin', 'superadmin']) {
        const res = await request(app)[method](path).set('Authorization', auth[role]);
        expect(res.status, `${role} ${path}`).toBe(403);
      }
    }
    expect((await status()).status).toBe(200);
  });

  it('hanya admin yang bisa menyalakan mode, dan mode mati sendiri', async () => {
    for (const role of ['customer', 'staff', 'testing']) {
      expect((await setMode(true, role)).status, role).toBe(403);
    }
    await setMode(true);
    await db('site_settings')
      .where({ key: 'testing_mode' })
      .update({ value: JSON.stringify({ until: new Date(Date.now() - 1000).toISOString() }) });
    expect((await status()).status).toBe(404);
  });

  it('hanya menyentuh data uji, membersihkannya, lalu menutup endpoint', async () => {
    await setMode(true);
    const real = (await guest('Pelanggan Asli')).body.data;
    const test = (await guest(TEST_GUEST_NAME)).body.data;
    const approve = (code: string) =>
      request(app)
        .post(`/api/testing/reservations/${code}/approve`)
        .set('Authorization', auth.testing);
    for (const { accessCode } of [real, test]) {
      await request(app).post('/api/payments/guest/qris').send({ accessCode });
    }
    expect((await approve(real.id)).status).toBe(404);
    expect((await approve(test.id)).body.data.status).toBe('paid');

    const done = await request(app).post('/api/testing/finish').set('Authorization', auth.testing);
    expect(done.body.data).toMatchObject({ deleted: 1, mode: { enabled: false } });
    expect((await db('reservations').select('code')).map((r) => r.code)).toEqual([real.id]);
    expect((await status()).status).toBe(404);
  });

  it('nomor invoice tetap unik setelah data uji di tengah dihapus', async () => {
    const [first, second] = [(await guest('A satu')).body.data, (await guest('B dua')).body.data];
    await db('reservations').where({ code: first.id }).del();
    const third = await guest('C tiga');
    expect(third.status).toBe(201);
    expect(third.body.data.id > second.id).toBe(true);
  });
});
