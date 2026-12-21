import type { Request, Response } from 'express';
import { z } from 'zod';
import { paymentRepository } from '../repositories/PaymentRepository';
import { paymentService } from '../services/PaymentService';
import { salonCheck } from '../services/TelegramChecks';
import {
  type TelegramUpdateInput,
  escapeTelegramHtml,
  getTelegramConfig,
  isAuthorizedTelegramActor,
  isTelegramConfigured,
  parseTelegramCallbackData,
  telegramService,
  verifyTelegramWebhookSecret,
} from '../services/TelegramService';
import { HttpError } from '../utils/problemDetails';
import { ok } from '../utils/response';

const TelegramUpdateSchema = z
  .object({
    update_id: z.number().optional(),
    message: z
      .object({
        message_id: z.number(),
        from: z
          .object({
            id: z.number(),
            first_name: z.string().optional(),
            last_name: z.string().optional(),
            username: z.string().optional(),
          })
          .optional(),
        chat: z.object({
          id: z.number(),
          type: z.string().optional(),
        }),
        text: z.string().optional(),
      })
      .optional(),
    callback_query: z
      .object({
        id: z.string(),
        from: z.object({
          id: z.number(),
          first_name: z.string().optional(),
          last_name: z.string().optional(),
          username: z.string().optional(),
        }),
        message: z
          .object({
            message_id: z.number(),
            chat: z.object({ id: z.number() }),
          })
          .optional(),
        data: z.string().optional(),
      })
      .optional(),
  })
  .passthrough();

export interface TelegramProcessResult {
  handled: string;
  paymentId?: string;
  reservationCode?: string;
  status?: string;
}

async function replyOrEdit(
  chatId: string | number | undefined,
  messageId: number | undefined,
  text: string,
  replyMarkup?: Parameters<typeof telegramService.sendMessage>[2],
) {
  if (chatId === undefined) return;
  if (messageId !== undefined) {
    await telegramService.editMessageText(chatId, messageId, text, replyMarkup);
    return;
  }
  await telegramService.sendMessage(chatId, text, replyMarkup);
}

function errorMessageOf(err: unknown): { status: string; message: string } {
  if (err instanceof HttpError) {
    return { status: String(err.status), message: err.message };
  }
  return {
    status: '500',
    message: 'Gagal memproses perintah Telegram',
  };
}

export async function processTelegramUpdate(rawBody: unknown): Promise<TelegramProcessResult> {
  const parsed = TelegramUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(400, 'Payload webhook Telegram tidak valid');
  }
  const update = parsed.data as TelegramUpdateInput;

  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat.id;
    const messageId = cq.message?.message_id;
    const actorName =
      [cq.from.first_name, cq.from.last_name].filter(Boolean).join(' ').trim() ||
      (cq.from.username ? `@${cq.from.username}` : 'Admin Telegram');

    if (chatId === undefined || !isAuthorizedTelegramActor(chatId, cq.from.id)) {
      await telegramService.answerCallbackQuery(
        cq.id,
        'Akses ditolak. Chat ID Anda tidak terdaftar sebagai admin.',
        true,
      );
      return { handled: 'unauthorized-callback' };
    }

    const action = parseTelegramCallbackData(cq.data);
    if (!action) {
      await telegramService.answerCallbackQuery(cq.id, 'Aksi tombol tidak dikenali.');
      return { handled: 'unknown-callback' };
    }

    if (action.type === 'check') {
      await telegramService.answerCallbackQuery(cq.id, 'Memeriksa data salon…');
      await telegramService.sendMessage(chatId, await salonCheck(action.command));
      return { handled: 'cmd-' + action.command.slice(1) };
    }
    if (action.type === 'cmd_pending') {
      const pending = await paymentService.listPendingForTelegram();
      const msg = telegramService.formatPendingList(pending);
      await telegramService.answerCallbackQuery(cq.id, 'Antrean pembayaran diperbarui.');
      await replyOrEdit(chatId, messageId, msg.text, msg.replyMarkup);
      return { handled: 'cmd-pending' };
    }

    if (action.type === 'cmd_summary') {
      const s = await paymentService.summary();
      const msg = telegramService.formatSummaryMessage(s);
      await telegramService.answerCallbackQuery(cq.id, 'Ringkasan diperbarui.');
      await replyOrEdit(chatId, messageId, msg.text, msg.replyMarkup);
      return { handled: 'cmd-summary' };
    }

    if (action.type === 'pay_approve') {
      try {
        const result = await paymentService.verifyByIdOrCode(
          action.targetCode,
          `telegram:${actorName}`,
          { notifyTelegram: false },
        );
        await paymentRepository.insertWebhookLog({
          source: 'telegram-webhook',
          event_type: 'pay_approve',
          payment_id: result.payment.id,
          reservation_code: result.reservationCode,
          payload: {
            action: 'pay_approve',
            targetCode: action.targetCode,
            paymentCode: result.payment.code,
            actor: actorName,
            alreadyPaid: result.alreadyPaid,
          },
          status: 'matched',
        });
        await telegramService.answerCallbackQuery(
          cq.id,
          result.alreadyPaid ? 'Pembayaran sudah berstatus lunas.' : 'Pembayaran disetujui!',
        );
        const text = [
          '<b>PEMBAYARAN DISETUJUI — TIEN SALON</b>',
          '',
          `Invoice: <code>${escapeTelegramHtml(result.reservationCode)}</code>`,
          `Pembayaran: <code>${escapeTelegramHtml(result.payment.code)}</code>`,
          `Disetujui oleh: ${escapeTelegramHtml(actorName)}`,
          'Status reservasi sekarang: <b>Confirmed</b>.',
        ].join('\n');
        await replyOrEdit(chatId, messageId, text, {
          inline_keyboard: [[{ text: '📋 Antrean Pending', callback_data: 'cmd:pending' }]],
        });
        return {
          handled: 'pay-approve',
          paymentId: result.payment.code,
          reservationCode: result.reservationCode,
          status: result.payment.status,
        };
      } catch (err) {
        const { status, message } = errorMessageOf(err);
        await telegramService.answerCallbackQuery(cq.id, message, true);
        return { handled: 'error', status };
      }
    }

    if (action.type === 'pay_reject') {
      try {
        const result = await paymentService.rejectByIdOrCode(
          action.targetCode,
          `telegram:${actorName}`,
          'Ditolak oleh admin via Bot Telegram',
        );
        await paymentRepository.insertWebhookLog({
          source: 'telegram-webhook',
          event_type: 'pay_reject',
          payment_id: result.payment.id,
          reservation_code: result.reservationCode,
          payload: {
            action: 'pay_reject',
            targetCode: action.targetCode,
            paymentCode: result.payment.code,
            actor: actorName,
          },
          status: 'rejected_by_admin',
        });
        await telegramService.answerCallbackQuery(cq.id, 'Pembayaran ditolak.');
        const text = [
          '<b>PEMBAYARAN DITOLAK — TIEN SALON</b>',
          '',
          `Invoice: <code>${escapeTelegramHtml(result.reservationCode)}</code>`,
          `Pembayaran: <code>${escapeTelegramHtml(result.payment.code)}</code>`,
          `Ditolak oleh: ${escapeTelegramHtml(actorName)}`,
        ].join('\n');
        await replyOrEdit(chatId, messageId, text, {
          inline_keyboard: [[{ text: '📋 Antrean Pending', callback_data: 'cmd:pending' }]],
        });
        return {
          handled: 'pay-reject',
          paymentId: result.payment.code,
          reservationCode: result.reservationCode,
          status: result.payment.status,
        };
      } catch (err) {
        const { status, message } = errorMessageOf(err);
        await telegramService.answerCallbackQuery(cq.id, message, true);
        return { handled: 'error', status };
      }
    }
  }

  if (update.message?.text) {
    const chatId = update.message.chat.id;
    const fromId = update.message.from?.id;
    const rawText = update.message.text.trim();
    const parts = rawText.split(/\s+/);
    const cmd = parts[0]?.toLowerCase().split('@')[0] ?? '';

    if (cmd === '/id') {
      await telegramService.sendMessage(
        chatId,
        `Chat ID: <code>${chatId}</code>\nUser ID: <code>${fromId ?? '-'}</code>`,
      );
      return { handled: 'cmd-id' };
    }

    if (!isAuthorizedTelegramActor(chatId, fromId)) {
      await telegramService.sendMessage(
        chatId,
        'Maaf, akun Telegram ini belum terdaftar sebagai admin TIEN SALON.',
      );
      return { handled: 'unauthorized-message' };
    }

    const actorName =
      [update.message.from?.first_name, update.message.from?.last_name]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      (update.message.from?.username ? `@${update.message.from.username}` : 'Admin Telegram');

    if (['/rag', '/reservasi', '/layanan', '/bayar'].includes(cmd)) {
      await telegramService.sendMessage(chatId, await salonCheck(cmd, parts[1]));
      return { handled: 'cmd-' + cmd.slice(1) };
    }
    if (cmd === '/start' || cmd === '/menu' || cmd === '/help') {
      const s = await paymentService.summary();
      const msg = telegramService.formatSummaryMessage(s);
      await telegramService.sendMessage(
        chatId,
        [
          msg.text,
          '',
          '/reservasi · Jadwal hari ini',
          '/reservasi YYYY-MM-DD · Jadwal tanggal tertentu',
          '/reservasi KODE · Detail reservasi',
          '/layanan · Harga dan durasi',
          '/rag · Cek kesiapan RAG',
          '/pending · Antrean',
          '/bayar PAY-XXXXXX · Status pembayaran',
          '/approve PAY-XXXXXX · Setujui setelah dana masuk',
          '/tolak PAY-XXXXXX alasan · Tolak',
          '/summary · Ringkasan',
        ].join('\n'),
        msg.replyMarkup,
      );
      return { handled: 'cmd-menu' };
    }

    if (cmd === '/pending') {
      const pending = await paymentService.listPendingForTelegram();
      const msg = telegramService.formatPendingList(pending);
      await telegramService.sendMessage(chatId, msg.text, msg.replyMarkup);
      return { handled: 'cmd-pending' };
    }

    if (cmd === '/summary') {
      const s = await paymentService.summary();
      const msg = telegramService.formatSummaryMessage(s);
      await telegramService.sendMessage(chatId, msg.text, msg.replyMarkup);
      return { handled: 'cmd-summary' };
    }

    if (cmd === '/approve' && parts[1]) {
      const targetCode = parts[1].trim().replace(/^#/, '');
      try {
        const result = await paymentService.verifyByIdOrCode(targetCode, `telegram:${actorName}`, {
          notifyTelegram: false,
        });
        await paymentRepository.insertWebhookLog({
          source: 'telegram-webhook',
          event_type: 'cmd_approve',
          payment_id: result.payment.id,
          reservation_code: result.reservationCode,
          payload: {
            action: '/approve',
            targetCode,
            paymentCode: result.payment.code,
            actor: actorName,
          },
          status: 'matched',
        });
        await telegramService.sendMessage(
          chatId,
          `Pembayaran <code>${escapeTelegramHtml(result.payment.code)}</code> (${escapeTelegramHtml(result.reservationCode)}) telah disetujui.`,
        );
        return { handled: 'cmd-approve', paymentId: result.payment.code };
      } catch (err) {
        const { status, message } = errorMessageOf(err);
        await telegramService.sendMessage(chatId, escapeTelegramHtml(message));
        return { handled: 'error', status };
      }
    }

    if (cmd === '/tolak' && parts[1]) {
      const targetCode = parts[1].trim().replace(/^#/, '');
      const reason = parts.slice(2).join(' ').trim() || undefined;
      try {
        const result = await paymentService.rejectByIdOrCode(
          targetCode,
          `telegram:${actorName}`,
          reason,
        );
        await paymentRepository.insertWebhookLog({
          source: 'telegram-webhook',
          event_type: 'cmd_reject',
          payment_id: result.payment.id,
          reservation_code: result.reservationCode,
          payload: {
            action: '/tolak',
            targetCode,
            paymentCode: result.payment.code,
            reason,
            actor: actorName,
          },
          status: 'rejected_by_admin',
        });
        await telegramService.sendMessage(
          chatId,
          `Pembayaran <code>${escapeTelegramHtml(result.payment.code)}</code> (${escapeTelegramHtml(result.reservationCode)}) telah ditolak.`,
        );
        return { handled: 'cmd-reject', paymentId: result.payment.code };
      } catch (err) {
        const { status, message } = errorMessageOf(err);
        await telegramService.sendMessage(chatId, escapeTelegramHtml(message));
        return { handled: 'error', status };
      }
    }
  }

  return { handled: 'ignored' };
}

export async function telegramWebhookStatus(req: Request, res: Response): Promise<void> {
  const cfg = getTelegramConfig();
  res.set('Cache-Control', 'no-store');
  const secret = req.header('x-telegram-bot-api-secret-token');
  if (secret) {
    if (!verifyTelegramWebhookSecret(secret))
      throw new HttpError(401, 'Secret webhook Telegram tidak valid');
    const admin = req.header('x-telegram-admin-id');
    const bot = await telegramService.getUsername();
    ok(res, {
      bot,
      adminMatches: cfg.chatIds.length === 1 && isAuthorizedTelegramActor(admin, admin),
    });
    return;
  }
  ok(res, {
    configured: isTelegramConfigured(),
    webhookSecretConfigured: Boolean(cfg.webhookSecret),
  });
}

export async function handleTelegramWebhook(req: Request, res: Response): Promise<void> {
  const secretToken = req.header('x-telegram-bot-api-secret-token');
  if (!verifyTelegramWebhookSecret(secretToken)) {
    throw new HttpError(401, 'Secret webhook Telegram tidak valid');
  }

  const result = await processTelegramUpdate(req.body);
  ok(res, result);
}
