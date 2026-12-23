import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { db } from '../src/config/db';
import { down, up } from '../src/db/migrations/20261224000012_service_content';
import { prepareDb } from './helpers';

const app = createApp();

beforeAll(async () => {
  await prepareDb();
});

describe('GET /api/services', () => {
  it('mengembalikan daftar layanan publik', async () => {
    const res = await request(app).get('/api/services');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(6);
    expect(res.body.data[0]).toMatchObject({
      id: expect.any(Number),
      name: expect.any(String),
      slug: expect.any(String),
      price: expect.any(Number),
      durationMin: expect.any(Number),
    });
  });
});

describe('GET /api/services/:slug', () => {
  it('mengembalikan detail layanan', async () => {
    const res = await request(app).get('/api/services/precision-haircut');
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Precision Haircut');
  });

  it('404 untuk slug tidak ada', async () => {
    const res = await request(app).get('/api/services/tidak-ada');
    expect(res.status).toBe(404);
  });
});

describe('Isi layanan dari admin', () => {
  it('manfaat dan unggulan tersimpan, bisa diubah, dan tampil di katalog publik', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@rag-salon.id', password: 'Password123!' });
    const auth = { Authorization: `Bearer ${login.body.data.token}` };
    const body = {
      name: 'Creambath Alpukat',
      category: 'Hair Treatment',
      price: 75000,
      durationMin: 60,
      benefits: ['Rambut lembap', 'Aroma segar, alami'],
      isFeatured: true,
    };
    const created = await request(app).post('/api/services').set(auth).send(body);
    expect(created.status).toBe(201);
    const { id, slug } = created.body.data;
    const shown = async () => (await request(app).get(`/api/services/${slug}`)).body.data;
    expect(await shown()).toMatchObject({ benefits: body.benefits, isFeatured: true });

    // Changing something else keeps the list, also when the slug changes.
    const edit = (data: object) => request(app).put(`/api/services/id/${id}`).set(auth).send(data);
    expect((await edit({ price: 80000 })).status).toBe(200);
    expect(await shown()).toMatchObject({ price: 80000, benefits: body.benefits });
    expect((await edit({ benefits: [], isFeatured: false })).status).toBe(200);
    expect(await shown()).toMatchObject({ benefits: [], isFeatured: false });

    for (const benefits of [['a'.repeat(61)], Array.from({ length: 9 }, (_, i) => `m${i}`), [' ']])
      expect((await edit({ benefits })).status).toBe(400);
  });

  it('migrasi mengisi layanan yang sudah ada tanpa mengubah harganya', async () => {
    const before = await db('services').orderBy('id').select('slug', 'price', 'name');
    await down(db);
    await up(db);
    expect(await db('services').orderBy('id').select('slug', 'price', 'name')).toEqual(before);
    const res = await request(app).get('/api/services/precision-haircut');
    expect(res.body.data).toMatchObject({ isFeatured: true });
    expect(res.body.data.benefits).toContain('Layer dan framing presisi');
  });
});
