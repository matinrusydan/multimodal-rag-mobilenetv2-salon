import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { verifyQrisCrc } from '../src/utils/qris';
import { prepareDb } from './helpers';

const app = createApp();

async function loginToken(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  return res.body.data.token;
}

async function createReservation(token: string): Promise<string> {
  const res = await request(app)
    .post('/api/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send({ serviceIds: [1], date: '2026-12-10', time: '11:00' });
  return res.body.data.id;
}

beforeAll(async () => {
  await prepareDb();
});

describe('QRIS Statis & Telegram Bot Webhook', () => {
  it('membuat QRIS EMVCo dengan kode unik, konfirmasi customer, dan verifikasi via webhook Telegram', async () => {
    const token = await loginToken('customer@rag-salon.id');
    const reservationId = await createReservation(token);

    const qrRes = await request(app)
      .post('/api/payments/qris')
      .set('Authorization', `Bearer ${token}`)
      .send({ reservationId });
    expect(qrRes.status).toBe(200);
    const qrData = qrRes.body.data;
    expect(qrData.paymentId).toMatch(/^PAY-\d{6}$/);
    expect(qrData.nmid).toBe('ID1026562587471');
    expect(qrData.merchantName).toBe('TIEN SALON');
    expect(qrData.status).toBe('pending');
    expect(qrData.uniqueCode).toBeGreaterThan(0);
    expect(qrData.payableAmount).toBe(qrData.baseAmount + qrData.uniqueCode);
    expect(verifyQrisCrc(qrData.qrisPayload)).toBe(true);
    expect(qrData.qrDataUrl).toMatch(/^data:image\/png;base64,/);

    const confirmRes = await request(app)
      .post('/api/payments/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({ reservationId });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('awaiting_verification');

    const unauthorizedHook = await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'wrong-secret')
      .send({ update_id: 1 });
    expect(unauthorizedHook.status).toBe(401);

    const chatIdNum = Number(env.TELEGRAM_CHAT_ID.split(/[\s,]+/)[0] || '7738678802');
    const approveHook = await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', env.TELEGRAM_WEBHOOK_SECRET)
      .send({
        update_id: 2,
        callback_query: {
          id: 'cbq-test-1',
          from: { id: chatIdNum, first_name: 'Admin' },
          message: { message_id: 101, chat: { id: chatIdNum } },
          data: `pay_approve:${qrData.paymentId}`,
        },
      });
    expect(approveHook.status).toBe(200);
    expect(approveHook.body.data.handled).toBe('pay-approve');

    const statusRes = await request(app)
      .get(`/api/payments/${reservationId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe('paid');

    const resDetail = await request(app)
      .get(`/api/reservations/${reservationId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(resDetail.body.data.status).toBe('confirmed');
  });

  it('mengizinkan admin menyetujui pembayaran pending lewat /api/payments/admin/:id/verify', async () => {
    const customerToken = await loginToken('customer@rag-salon.id');
    const adminToken = await loginToken('admin@rag-salon.id');
    const reservationId = await createReservation(customerToken);

    const qrRes = await request(app)
      .post('/api/payments/qris')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reservationId });
    expect(qrRes.status).toBe(200);

    const listRes = await request(app)
      .get(`/api/payments?search=${qrRes.body.data.paymentId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    const rowId = listRes.body.data.items[0].id as number;

    const verifyRes = await request(app)
      .post(`/api/payments/admin/${rowId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.status).toBe('paid');
  });

  it('menangani callback tombol Telegram untuk kode pembayaran tidak ditemukan tanpa crash 500', async () => {
    const chatIdNum = Number(env.TELEGRAM_CHAT_ID.split(/[\s,]+/)[0] || '7738678802');
    const missingHook = await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', env.TELEGRAM_WEBHOOK_SECRET)
      .send({
        update_id: 99,
        callback_query: {
          id: 'cbq-missing-1',
          from: { id: chatIdNum, first_name: 'Admin' },
          message: { message_id: 102, chat: { id: chatIdNum } },
          data: 'pay_approve:PAY-999999',
        },
      });
    expect(missingHook.status).toBe(200);
    expect(missingHook.body.data).toEqual({ handled: 'error', status: '404' });
  });
});
