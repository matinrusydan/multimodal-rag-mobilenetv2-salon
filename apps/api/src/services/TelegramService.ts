import { env } from '../config/env';
import type { AdminPaymentRow, PaymentRow } from '../repositories/PaymentRepository';
import { timingSafeEqualString } from '../utils/qris';

const TELEGRAM_API_BASE = 'https://api.telegram.org';

export interface TelegramInlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][];
}

export type TelegramCallbackAction =
  | { type: 'check'; command: '/rag' | '/reservasi' | '/layanan' }
  | { type: 'pay_approve'; targetCode: string }
  | { type: 'pay_reject'; targetCode: string }
  | { type: 'cmd_pending' }
  | { type: 'cmd_summary' };

export interface TelegramUpdateInput {
  update_id?: number;
  message?: {
    message_id: number;
    from?: { id: number; first_name?: string; last_name?: string; username?: string };
    chat: { id: number; type?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from: { id: number; first_name?: string; last_name?: string; username?: string };
    message?: { message_id: number; chat: { id: number } };
    data?: string;
  };
}

export function escapeTelegramHtml(raw: unknown): string {
  const text = raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw ?? '');
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getTelegramConfig(): {
  botToken: string;
  chatIds: string[];
  webhookSecret: string;
  appUrl: string;
} {
  const chatIds = Array.from(
    new Set(
      env.TELEGRAM_CHAT_ID.split(/[\s,]+/)
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  );
  return {
    botToken: env.TELEGRAM_BOT_TOKEN.trim(),
    chatIds,
    webhookSecret: env.TELEGRAM_WEBHOOK_SECRET.trim(),
    appUrl: env.PUBLIC_APP_URL.trim().replace(/\/$/, '') || 'http://localhost:3000',
  };
}

export function isTelegramConfigured(): boolean {
  const cfg = getTelegramConfig();
  return Boolean(cfg.botToken && cfg.chatIds.length > 0);
}

export function verifyTelegramWebhookSecret(providedSecret: string | null | undefined): boolean {
  const { webhookSecret } = getTelegramConfig();
  if (!webhookSecret || !providedSecret) return false;
  return timingSafeEqualString(providedSecret, webhookSecret);
}

export function isAuthorizedTelegramActor(
  chatId?: string | number | null,
  userId?: string | number | null,
): boolean {
  const { chatIds } = getTelegramConfig();
  if (chatIds.length === 0) return false;
  const chatStr = chatId !== null && chatId !== undefined ? String(chatId).trim() : '';
  const userStr = userId !== null && userId !== undefined ? String(userId).trim() : '';
  return /^\d+$/.test(chatStr) && chatStr === userStr && chatIds.includes(chatStr);
}

export function parseTelegramCallbackData(data?: string): TelegramCallbackAction | null {
  if (!data) return null;
  if (data === 'cmd:rag') return { type: 'check', command: '/rag' };
  if (data === 'cmd:reservasi') return { type: 'check', command: '/reservasi' };
  if (data === 'cmd:layanan') return { type: 'check', command: '/layanan' };
  if (data === 'cmd:pending') return { type: 'cmd_pending' };
  if (data === 'cmd:summary') return { type: 'cmd_summary' };
  if (data.startsWith('pay_approve:')) {
    const targetCode = data.slice('pay_approve:'.length).trim();
    return targetCode ? { type: 'pay_approve', targetCode } : null;
  }
  if (data.startsWith('pay_reject:')) {
    const targetCode = data.slice('pay_reject:'.length).trim();
    return targetCode ? { type: 'pay_reject', targetCode } : null;
  }
  return null;
}

async function callTelegramApi(method: string, body: Record<string, unknown>): Promise<boolean> {
  const { botToken } = getTelegramConfig();
  if (!botToken || env.NODE_ENV === 'test') {
    return false;
  }
  try {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export class TelegramService {
  async getUsername(): Promise<string | null> {
    const { botToken } = getTelegramConfig();
    if (!botToken) return null;
    try {
      const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/getMe`, {
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      const body = (await response.json()) as { result?: { username?: string } };
      return response.ok ? (body.result?.username ?? null) : null;
    } catch {
      return null;
    }
  }
  async sendMessage(
    chatId: string | number,
    text: string,
    replyMarkup?: TelegramInlineKeyboardMarkup,
  ): Promise<boolean> {
    return callTelegramApi('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async editMessageText(
    chatId: string | number,
    messageId: number,
    text: string,
    replyMarkup?: TelegramInlineKeyboardMarkup,
  ): Promise<boolean> {
    return callTelegramApi('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async answerCallbackQuery(
    callbackQueryId: string,
    text: string,
    showAlert = false,
  ): Promise<boolean> {
    return callTelegramApi('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text,
      show_alert: showAlert,
    });
  }

  async notifyPaymentConfirmation(params: {
    payment: PaymentRow;
    reservationCode: string;
    customerName: string;
    customerEmail?: string;
    customerPhone?: string;
    date: string | Date;
    time: string;
  }): Promise<boolean> {
    const cfg = getTelegramConfig();
    if (!cfg.botToken || cfg.chatIds.length === 0) return false;

    const baseAmount = params.payment.base_amount ?? params.payment.amount;
    const uniqueCode = params.payment.unique_code ?? 0;
    const nmid = params.payment.qris_nmid || env.QRIS_MERCHANT_NMID;
    const merchant = params.payment.qris_merchant_name || env.QRIS_MERCHANT_NAME;

    const lines = [
      '<b>KONFIRMASI PEMBAYARAN QRIS STATIS — TIEN SALON</b>',
      '',
      `Invoice: <code>${escapeTelegramHtml(params.reservationCode)}</code>`,
      `Kode Pembayaran: <code>${escapeTelegramHtml(params.payment.code)}</code>`,
      `Pelanggan: <b>${escapeTelegramHtml(params.customerName)}</b>`,
      ...(params.customerEmail ? [`Email: ${escapeTelegramHtml(params.customerEmail)}`] : []),
      ...(params.customerPhone ? [`Telepon: ${escapeTelegramHtml(params.customerPhone)}`] : []),
      `Jadwal: ${escapeTelegramHtml(params.date)} pukul ${escapeTelegramHtml(params.time)}`,
      `Subtotal Layanan: ${formatRupiah(baseAmount)}`,
      `Kode Unik: <code>+${uniqueCode}</code>`,
      `Total Transfer QRIS: <b>${formatRupiah(params.payment.amount)}</b>`,
      `Merchant: ${escapeTelegramHtml(merchant)} (${escapeTelegramHtml(nmid)})`,
      '',
      'Pelanggan menekan tombol <i>Konfirmasi Pembayaran</i>. Periksa mutasi QRIS lalu pilih aksi di bawah:',
    ];

    const keyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '✅ Setujui Pembayaran', callback_data: `pay_approve:${params.payment.code}` },
          { text: '❌ Tolak', callback_data: `pay_reject:${params.payment.code}` },
        ],
        [
          { text: '📋 Antrean Pending', callback_data: 'cmd:pending' },
          { text: '📊 Ringkasan', callback_data: 'cmd:summary' },
        ],
      ],
    };

    const results = await Promise.all(
      cfg.chatIds.map((chatId) => this.sendMessage(chatId, lines.join('\n'), keyboard)),
    );
    return results.some(Boolean);
  }

  async notifyPaymentVerified(params: {
    payment: PaymentRow;
    reservationCode: string;
    verifiedBy: string;
  }): Promise<boolean> {
    const cfg = getTelegramConfig();
    if (!cfg.botToken || cfg.chatIds.length === 0) return false;

    const text = [
      '<b>PEMBAYARAN TERVERIFIKASI LUNAS — TIEN SALON</b>',
      '',
      `Invoice: <code>${escapeTelegramHtml(params.reservationCode)}</code>`,
      `Pembayaran: <code>${escapeTelegramHtml(params.payment.code)}</code>`,
      `Nominal: <b>${formatRupiah(params.payment.amount)}</b>`,
      `Verifikator: ${escapeTelegramHtml(params.verifiedBy)}`,
      'Status reservasi otomatis berubah menjadi <b>Confirmed</b>.',
    ].join('\n');

    const results = await Promise.all(cfg.chatIds.map((chatId) => this.sendMessage(chatId, text)));
    return results.some(Boolean);
  }

  formatPendingList(rows: AdminPaymentRow[]): {
    text: string;
    replyMarkup: TelegramInlineKeyboardMarkup;
  } {
    if (rows.length === 0) {
      return {
        text: '<b>ANTREAN VERIFIKASI PEMBAYARAN</b>\n\nTidak ada pembayaran yang menunggu verifikasi saat ini.',
        replyMarkup: {
          inline_keyboard: [[{ text: '📊 Ringkasan', callback_data: 'cmd:summary' }]],
        },
      };
    }

    const lines = ['<b>ANTREAN VERIFIKASI PEMBAYARAN QRIS</b>', ''];
    const buttons: TelegramInlineKeyboardButton[][] = [];
    for (const row of rows.slice(0, 6)) {
      const badge = row.status === 'awaiting_verification' ? 'Menunggu Verifikasi' : 'Pending QR';
      lines.push(
        `• <code>${escapeTelegramHtml(row.code)}</code> (${escapeTelegramHtml(row.reservation_code)}) — ${escapeTelegramHtml(row.customer_name)} — <b>${formatRupiah(row.amount)}</b> [${badge}]`,
      );
      buttons.push([
        { text: `✅ ${row.code}`, callback_data: `pay_approve:${row.code}` },
        { text: `❌ ${row.code}`, callback_data: `pay_reject:${row.code}` },
      ]);
    }
    buttons.push([{ text: '🔄 Muat Ulang', callback_data: 'cmd:pending' }]);

    return { text: lines.join('\n'), replyMarkup: { inline_keyboard: buttons } };
  }

  formatSummaryMessage(summary: { totalPaid: number; countPaid: number; pendingCount: number }): {
    text: string;
    replyMarkup: TelegramInlineKeyboardMarkup;
  } {
    const text = [
      '<b>RINGKASAN PEMBAYARAN — TIEN SALON</b>',
      '',
      `Total Pemasukan Lunas: <b>${formatRupiah(summary.totalPaid)}</b>`,
      `Transaksi Lunas: <b>${summary.countPaid}</b>`,
      `Menunggu Pembayaran / Verifikasi: <b>${summary.pendingCount}</b>`,
    ].join('\n');

    return {
      text,
      replyMarkup: {
        inline_keyboard: [
          [
            { text: 'Antrean pembayaran', callback_data: 'cmd:pending' },
            { text: 'Ringkasan', callback_data: 'cmd:summary' },
          ],
          [
            { text: 'Reservasi hari ini', callback_data: 'cmd:reservasi' },
            { text: 'Cek RAG', callback_data: 'cmd:rag' },
            { text: 'Layanan', callback_data: 'cmd:layanan' },
          ],
        ],
      },
    };
  }
}

export const telegramService = new TelegramService();
