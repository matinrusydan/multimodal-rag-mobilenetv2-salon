import { createHash } from 'node:crypto';
import { z } from 'zod';
import { db } from '../config/db';
import { env } from '../config/env';
import { HttpError } from '../utils/problemDetails';
import {
  parseEmvTlv,
  verifyQrisCrc,
  extractMerchantInfo,
  serializeEmvTlv,
  convertStaticToDynamicQris,
  generateQrisDataUrl,
  timingSafeEqualString,
} from '../utils/qris';
import { isTelegramConfigured } from './TelegramService';

export const merchantSchema = z.object({
  merchantName: z.string().trim().min(1).max(25),
  nmid: z
    .string()
    .trim()
    .regex(/^ID\d{10,18}$/),
  payload: z
    .string()
    .trim()
    .max(1200)
    .regex(/^[\x20-\x7e]+$/),
});
export const saveSchema = merchantSchema.extend({
  webhookSecret: z
    .string()
    .trim()
    .min(16)
    .max(256)
    .regex(/^[\x21-\x7e]+$/)
    .optional(),
});
export const previewSchema = merchantSchema.extend({
  amount: z.number().int().min(1).max(100000000),
});
type Merchant = z.infer<typeof merchantSchema>;
type Stored = {
  id: number;
  merchant_name: string;
  nmid: string;
  payload: string;
  webhook_digest: string | null;
  updated_at: string;
};
const digest = (secret: string) => createHash('sha256').update(secret).digest('hex');
export function validateMerchant(input: Merchant) {
  const raw = input.payload;
  try {
    const tags = parseEmvTlv(raw);
    const fields = new Map(tags.map((t) => [t.id, t.value]));
    if (
      !verifyQrisCrc(raw) ||
      fields.size !== tags.length ||
      serializeEmvTlv(tags) !== raw ||
      !raw.startsWith('000201010211') ||
      fields.has('54') ||
      fields.get('53') !== '360' ||
      fields.get('58') !== 'ID' ||
      !fields.get('60') ||
      !fields.get('52') ||
      !raw.includes('ID.CO.QRIS.WWW')
    )
      throw new Error();
    const info = extractMerchantInfo(tags, '', '');
    if (info.nmid !== input.nmid || info.merchantName.trim() !== input.merchantName)
      throw new HttpError(422, 'Nama merchant atau NMID tidak sesuai dengan payload.');
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(422, 'Periksa payload EMVCo QRIS statis, mata uang, dan checksum.');
  }
}
export async function qrisConfig() {
  const row = await db<Stored>('qris_config').where({ id: 1 }).first();
  const secretDigest =
    row?.webhook_digest ||
    (env.QRIS_WEBHOOK_SECRET.trim() ? digest(env.QRIS_WEBHOOK_SECRET.trim()) : null);
  return {
    merchantName: row?.merchant_name ?? env.QRIS_MERCHANT_NAME,
    nmid: row?.nmid ?? env.QRIS_MERCHANT_NMID,
    payload: row?.payload ?? env.QRIS_STATIC_PAYLOAD,
    webhookConfigured: Boolean(secretDigest),
    telegramConfigured: isTelegramConfigured() && Boolean(env.TELEGRAM_WEBHOOK_SECRET),
    updatedAt: row?.updated_at ?? null,
    accepts: (value?: string | null) =>
      Boolean(secretDigest && value && timingSafeEqualString(digest(value), secretDigest)),
  };
}
export async function merchantInfo() {
  const { merchantName, nmid, payload, webhookConfigured, telegramConfigured, updatedAt } =
    await qrisConfig();
  return { merchantName, nmid, payload, webhookConfigured, telegramConfigured, updatedAt };
}
export async function saveMerchant(input: z.infer<typeof saveSchema>) {
  validateMerchant(input);
  const values = {
    merchant_name: input.merchantName,
    nmid: input.nmid,
    payload: input.payload,
    updated_at: db.fn.now(),
    ...(input.webhookSecret ? { webhook_digest: digest(input.webhookSecret) } : {}),
  };
  await db('qris_config')
    .insert({ id: 1, ...values })
    .onConflict('id')
    .merge(values);
  return merchantInfo();
}
export async function previewMerchant(input: z.infer<typeof previewSchema>) {
  validateMerchant(input);
  const { dynamicPayload, crc, amount } = convertStaticToDynamicQris(input.payload, input.amount);
  return {
    amount,
    crc,
    qrDataUrl: await generateQrisDataUrl(
      'PRATINJAU TIEN SALON | TANPA TRANSAKSI | Rp' + amount + ' | ' + crc,
    ),
    dynamicLength: dynamicPayload.length,
  };
}
