import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prepareDb } from './helpers';

const app = createApp();
const PASSWORD = 'Password123!';
const CUSTOMER = 'customer@rag-salon.id';
const STAFF = 'staff@rag-salon.id';

const login = (email: string, password = PASSWORD) =>
  request(app).post('/api/auth/login').send({ email, password });
const token = async (email: string, password?: string): Promise<string> =>
  (await login(email, password)).body.data.token;
const put = (path: string, bearer: string, body: object) =>
  request(app).put(`/api/auth/${path}`).set('Authorization', `Bearer ${bearer}`).send(body);
const session = (bearer: string) =>
  request(app).get('/api/auth/session').set('Authorization', `Bearer ${bearer}`);

const profile = { name: 'Rani Contoh', email: CUSTOMER, phone: '0812-0000-0000' };

beforeAll(async () => {
  await prepareDb();
});

describe('profil akun', () => {
  it('username bisa dibuat sekali, lalu terkunci', async () => {
    const bearer = await token(CUSTOMER);
    const first = await put('profile', bearer, { ...profile, username: 'Rani.Contoh' });
    expect(first.body.data).toMatchObject({ ...profile, username: 'rani.contoh' });

    const second = await put('profile', bearer, { ...profile, username: 'lain' });
    expect(second.status).toBe(400);
    expect(second.body.detail).toBe('Username tidak bisa diganti');

    expect((await put('profile', bearer, { ...profile, name: 'Rani' })).status).toBe(200);
    const saved = await session(bearer);
    expect(saved.body.data).toMatchObject({ name: 'Rani', username: 'rani.contoh' });
    expect(JSON.stringify(saved.body)).not.toContain('password');
  });

  it('username dan email unik tanpa membedakan huruf besar', async () => {
    const bearer = await token(STAFF);
    const staff = { ...profile, email: STAFF };
    expect((await put('profile', bearer, { ...staff, username: 'RANI.contoh' })).status).toBe(409);
    const taken = await put('profile', bearer, {
      ...staff,
      email: 'Customer@RAG-salon.id',
      currentPassword: PASSWORD,
    });
    expect(taken.status).toBe(409);
    const register = (body: object) =>
      request(app)
        .post('/api/auth/register')
        .send({ name: 'Baru', email: 'baru@example.com', password: PASSWORD, ...body });
    expect((await register({ email: 'CUSTOMER@rag-salon.id' })).status).toBe(409);
    expect((await register({ username: 'Rani.Contoh' })).status).toBe(409);
    const created = await register({ username: 'Baru' });
    expect(created.body.data.user).toMatchObject({ username: 'baru', email: 'baru@example.com' });
  });

  it('masuk dengan email atau username, tidak dengan nama', async () => {
    const enter = (body: object) =>
      request(app)
        .post('/api/auth/login')
        .send({ password: PASSWORD, ...body });
    const byName = await enter({ username: 'Rani' });
    expect(byName.status).toBe(401);
    expect(byName.body.detail).toBe('Username atau password salah');
    expect((await enter({ email: 'Rani' })).status).toBe(400);

    const byUsername = await enter({ username: 'RANI.contoh' });
    expect(byUsername.body.data.user.email).toBe(CUSTOMER);
    expect((await enter({ email: CUSTOMER })).status).toBe(200);
    expect((await enter({ username: 'rani.contoh', password: 'salah' })).status).toBe(401);
    expect((await enter({})).status).toBe(400);
    expect((await enter({ email: CUSTOMER, username: 'baru' })).status).toBe(400);
  });

  it('ganti email butuh password dan langsung dipakai untuk masuk', async () => {
    const bearer = await token(CUSTOMER);
    const changed = { ...profile, email: 'rani.baru@example.com' };
    expect((await put('profile', bearer, changed)).status).toBe(400);
    expect((await put('profile', bearer, { ...changed, currentPassword: 'salah' })).status).toBe(
      400,
    );
    expect((await put('profile', bearer, { ...changed, currentPassword: PASSWORD })).status).toBe(
      200,
    );
    expect((await login(CUSTOMER)).status).toBe(401);
    expect((await login('Rani.Baru@example.com')).status).toBe(200);
  });

  it('ganti password mengeluarkan sesi lama', async () => {
    const email = 'rani.baru@example.com';
    const old = await token(email);
    const next = 'PasswordBaru456';
    const change = (body: object) => put('password', old, body);
    expect((await change({ currentPassword: 'salah', newPassword: next })).status).toBe(400);
    expect((await change({ currentPassword: PASSWORD, newPassword: 'pendek' })).status).toBe(400);
    expect((await change({ currentPassword: PASSWORD, newPassword: PASSWORD })).status).toBe(400);

    const done = await change({ currentPassword: PASSWORD, newPassword: next });
    expect(done.status).toBe(200);
    expect((await session(old)).status).toBe(401);
    expect((await session(done.body.data.token)).status).toBe(200);
    expect((await login(email)).status).toBe(401);
    expect((await login(email, next)).status).toBe(200);
  });

  it('tidak bisa menaikkan hak akses sendiri', async () => {
    const bearer = await token(STAFF);
    const before = (await session(bearer)).body.data;
    const res = await put('profile', bearer, {
      ...profile,
      email: STAFF,
      phone: null,
      type: 0,
      status: 'inactive',
      roles: ['SUPER_ADMIN'],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ type: before.type, phone: null });
    expect(res.body.data.roles).toEqual(before.roles);
  });

  it('butuh login', async () => {
    expect((await request(app).put('/api/auth/profile').send(profile)).status).toBe(401);
    expect((await request(app).put('/api/auth/password').send({})).status).toBe(401);
  });
});
