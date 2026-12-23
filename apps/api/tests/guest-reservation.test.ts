import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { generateAccessCode, normalizeAccessCode } from '../src/utils/accessCode';
import { prepareDb } from './helpers';

const app = createApp();
const date = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
const guest = {
  name: 'Contoh Tamu',
  phone: '0812-0000-0000',
  serviceIds: [1],
  date,
  time: '14:00',
};

async function token(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  return res.body.data.token;
}
const book = (body: object = guest) => request(app).post('/api/reservations/guest').send(body);
const track = (accessCode: string) =>
  request(app).post('/api/reservations/track').send({ accessCode });

beforeAll(async () => {
  await prepareDb();
});

describe('kode reservasi', () => {
  it('acak dan menerima huruf kecil atau tanpa tanda hubung', () => {
    const code = generateAccessCode();
    expect(code).toMatch(/^TS-[346789ACDEFGHJKMNPQRTVWXY]{4}-[346789ACDEFGHJKMNPQRTVWXY]{4}$/);
    expect(normalizeAccessCode(code.toLowerCase().replaceAll('-', ' '))).toBe(code);
    expect(normalizeAccessCode(code.slice(3))).toBe(code);
    expect(normalizeAccessCode('INV-20270110-001')).toBeNull();
  });
});

describe('reservasi tanpa akun', () => {
  it('dibuat, dicek dengan kode, dibayar, lalu muncul di admin', async () => {
    const created = await book();
    expect(created.status).toBe(201);
    const { accessCode, id } = created.body.data;
    expect(created.body.data).toMatchObject({ userId: null, customerName: 'Contoh Tamu', date });

    const found = await track(accessCode.toLowerCase());
    expect(found.status).toBe(200);
    expect(found.body.data).toMatchObject({ reservation: { id, time: '14:00' }, payment: null });
    expect(found.body.data.reservation.phone).toBeUndefined();

    const qris = await request(app).post('/api/payments/guest/qris').send({ accessCode });
    expect(qris.status).toBe(200);
    expect(qris.body.data.reservationId).toBe(id);
    const confirmed = await request(app).post('/api/payments/guest/confirm').send({ accessCode });
    expect(confirmed.body.data.status).toBe('awaiting_verification');

    const staff = await token('staff@rag-salon.id');
    const list = await request(app)
      .get(`/api/payments?page=1&pageSize=10&search=${id}`)
      .set('Authorization', `Bearer ${staff}`);
    expect(list.body.data.items[0]).toMatchObject({
      customerName: 'Contoh Tamu',
      customerPhone: '0812-0000-0000',
      userId: null,
    });
    const all = await request(app).get('/api/reservations').set('Authorization', `Bearer ${staff}`);
    expect(all.body.data.find((r: { id: string }) => r.id === id).customerName).toBe('Contoh Tamu');
  });

  it('menolak data tamu yang tidak lengkap, tanggal lampau, dan kode salah', async () => {
    expect((await book({ ...guest, phone: '' })).status).toBe(400);
    expect((await book({ ...guest, name: ' ' })).status).toBe(400);
    expect((await book({ ...guest, date: '2020-01-01' })).status).toBe(400);
    expect((await track('TS-AAAA-AAAA')).status).toBe(404);
  });

  it('nomor invoice tidak membuka reservasi atau pembayaran orang lain', async () => {
    const { accessCode, id } = (await book()).body.data;
    await request(app).post('/api/payments/guest/qris').send({ accessCode });
    expect((await track(id)).status).toBe(404);
    const auth = `Bearer ${await token('customer@rag-salon.id')}`;
    expect((await request(app).get(`/api/payments/${id}`).set('Authorization', auth)).status).toBe(
      403,
    );
    expect(
      (await request(app).get(`/api/reservations/${id}`).set('Authorization', auth)).status,
    ).toBe(403);
  });

  it('memesan bersamaan tetap mendapat nomor invoice berbeda', async () => {
    const results = await Promise.all([book(), book()]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(new Set(results.map((r) => r.body.data.id)).size).toBe(2);
  });
});

describe('riwayat milik sendiri', () => {
  it('mine=1 hanya memuat milik staf itu sendiri, lengkap dengan pembayaran', async () => {
    await book();
    const auth = `Bearer ${await token('staff@rag-salon.id')}`;
    const created = await request(app)
      .post('/api/reservations')
      .set('Authorization', auth)
      .send({
        name: 'Nama Kunjungan',
        serviceIds: [1],
        date,
        time: '10:00',
        phone: '081200000001',
      });
    const mine = await request(app).get('/api/reservations?mine=1').set('Authorization', auth);
    expect(mine.body.data.map((r: { id: string }) => r.id)).toEqual([created.body.data.id]);
    expect(mine.body.data[0]).toMatchObject({
      customerName: 'Nama Kunjungan',
      payment: null,
      phone: '081200000001',
    });
  });
});
