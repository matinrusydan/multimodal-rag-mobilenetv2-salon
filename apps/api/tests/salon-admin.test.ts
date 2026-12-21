import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { prepareDb } from './helpers';
import { env } from '../src/config/env';
import { qrisConfig } from '../src/services/QrisConfig';
import { processTelegramUpdate } from '../src/controllers/telegramController';
import { telegramService } from '../src/services/TelegramService';
import { db } from '../src/config/db';
import { calculateCrc16Ccitt, serializeEmvTlv } from '../src/utils/qris';
const app = createApp();
let admin = '',
  customer = '';
beforeAll(async () => {
  await prepareDb();
  const login = async (role: string) =>
    'Bearer ' +
    (
      await request(app)
        .post('/api/auth/login')
        .send({ email: role + '@rag-salon.id', password: 'Password123!' })
    ).body.data.token;
  admin = await login('admin');
  customer = await login('customer');
});
describe('Master kategori', () => {
  it('wajib, unik, berelasi, dan tidak dapat dihapus saat dipakai', async () => {
    const path = '/api/services/admin/categories';
    const payload = { name: 'Layanan uji', durationMin: 45, price: 75000 };
    await request(app)
      .post(path)
      .set('Authorization', customer)
      .send({ name: 'Kategori baru' })
      .expect(403);
    const { body } = await request(app)
      .post(path)
      .set('Authorization', admin)
      .send({ name: 'Kategori baru' })
      .expect(201);
    const catalog = await request(app).get('/api/services/catalog/categories').expect(200);
    expect(catalog.body.data).toContainEqual({ id: body.data.id, name: 'Kategori baru' });
    await request(app)
      .post(path)
      .set('Authorization', admin)
      .send({ name: 'kategori baru' })
      .expect(409);
    for (const category of [null, '', 'Tidak ada', undefined])
      expect(
        (
          await request(app)
            .post('/api/services')
            .set('Authorization', admin)
            .send({ ...payload, category })
        ).status,
      ).toBeGreaterThanOrEqual(400);
    await request(app)
      .post('/api/services')
      .set('Authorization', admin)
      .send({ ...payload, category: 'Kategori baru' })
      .expect(201);
    await request(app)
      .put(path + '/' + body.data.id)
      .set('Authorization', admin)
      .send({ name: 'Perawatan baru' })
      .expect(200);
    expect((await request(app).get('/api/services/layanan-uji')).body.data.category).toBe(
      'Perawatan baru',
    );
    await request(app)
      .delete(path + '/' + body.data.id)
      .set('Authorization', admin)
      .expect(409);
  });
});
describe('Merchant dan dashboard', () => {
  it('menjaga secret dan memeriksa merchant serta nominal QRIS', async () => {
    const path = '/api/payments/admin/qris-config';
    await request(app).get(path).set('Authorization', customer).expect(403);
    const nmid = 'ID0000000000000',
      merchantName = 'TIEN UJI';
    const code =
      serializeEmvTlv([
        { id: '00', value: '01' },
        { id: '01', value: '11' },
        { id: '51', value: '0014ID.CO.QRIS.WWW0215' + nmid },
        { id: '52', value: '7230' },
        { id: '53', value: '360' },
        { id: '58', value: 'ID' },
        { id: '59', value: merchantName },
        { id: '60', value: 'TASIKMALAYA' },
      ]) + '6304';
    const data = { merchantName, nmid, payload: code + calculateCrc16Ccitt(code) };
    await request(app)
      .put(path)
      .set('Authorization', admin)
      .send({ ...data, merchantName: 'LAIN' })
      .expect(422);
    const preview = await request(app)
      .post('/api/payments/admin/qris-preview')
      .set('Authorization', admin)
      .send({ ...data, amount: 123456 })
      .expect(200);
    expect(preview.body.data.amount).toBe(123456);
    const webhookSecret = 'local-test-secret-only';
    await request(app)
      .put(path)
      .set('Authorization', admin)
      .send({ ...data, webhookSecret })
      .expect(200);
    const result = await request(app).put(path).set('Authorization', admin).send(data).expect(200);
    expect(JSON.stringify(result.body)).not.toContain(webhookSecret);
    expect((await qrisConfig()).accepts(webhookSecret)).toBe(true);
    expect((await qrisConfig()).accepts('wrong')).toBe(false);
  });
  it('satu reservasi dengan dua layanan dihitung sekali', async () => {
    const r = await request(app)
      .post('/api/reservations')
      .set('Authorization', customer)
      .send({ serviceIds: [1, 2], date: '2026-12-21', time: '09:00' })
      .expect(201);
    const path = '/api/payments/admin/dashboard?end=2026-12-21&days=7';
    await request(app).get(path).set('Authorization', customer).expect(403);
    const { body } = await request(app).get(path).set('Authorization', admin).expect(200);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].items).toHaveLength(2);
    expect(body.data[0].code).toBe(r.body.data.id);
  });
  it('memeriksa status RAG tanpa membuat percakapan', async () => {
    const id = Number(env.TELEGRAM_CHAT_ID.split(',')[0]);
    const send = vi.spyOn(telegramService, 'sendMessage').mockResolvedValue(true);
    const fetchReady = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        status: 'configuration_ready',
        checks: [
          { name: 'catalog_api', ok: true, active_services: 6 },
          { name: 'runtime_corpus', ok: true, evidence_count: 82 },
          { name: 'generation_configuration', ok: true },
        ],
      }),
    );
    try {
      expect(
        (
          await processTelegramUpdate({
            message: { message_id: 6, chat: { id }, from: { id }, text: '/rag' },
          })
        ).handled,
      ).toBe('cmd-rag');
      expect(fetchReady).toHaveBeenCalledTimes(1);
      expect(fetchReady).toHaveBeenCalledWith(
        expect.stringMatching(/\/ai\/ready$/),
        expect.any(Object),
      );
      expect(send).toHaveBeenCalledWith(id, expect.stringContaining('82 referensi'));
    } finally {
      fetchReady.mockRestore();
      send.mockRestore();
    }
  });
  it('membatasi bot ke pemilik chat privat dan menampilkan cek reservasi', async () => {
    const id = Number(env.TELEGRAM_CHAT_ID.split(',')[0]);
    const msg = { message_id: 5, chat: { id }, from: { id }, text: '/reservasi 2026-12-21' };
    const send = vi.spyOn(telegramService, 'sendMessage').mockResolvedValue(true);
    try {
      expect(
        (await processTelegramUpdate({ message: { ...msg, from: { id: id + 1 } } })).handled,
      ).toBe('unauthorized-message');
      expect((await processTelegramUpdate({ message: { ...msg, chat: { id: -1 } } })).handled).toBe(
        'unauthorized-message',
      );
      expect((await processTelegramUpdate({ message: msg })).handled).toBe('cmd-reservasi');
      expect(send).toHaveBeenLastCalledWith(id, expect.stringContaining('INV-'));
      expect((await db('qris_config')).length).toBe(1);
    } finally {
      send.mockRestore();
    }
  });
});
