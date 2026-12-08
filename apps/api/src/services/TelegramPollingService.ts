import { env } from '../config/env';
import { logger } from '../config/logger';
import { processTelegramUpdate } from '../controllers/telegramController';
import { getTelegramConfig, isTelegramConfigured } from './TelegramService';

const TELEGRAM_API_BASE = 'https://api.telegram.org';

interface TelegramUpdateEnvelope {
  update_id: number;
  [key: string]: unknown;
}

function shouldEnablePolling(): boolean {
  if (env.NODE_ENV === 'test') return false;
  if (!isTelegramConfigured()) return false;
  if (env.TELEGRAM_POLLING_ENABLED === 'false') return false;
  if (env.NODE_ENV === 'production' && env.TELEGRAM_POLLING_ENABLED !== 'true') {
    return false;
  }
  return true;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

async function fetchWebhookUrl(botToken: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/getWebhookInfo`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!res.ok) return '';
  const body = (await res.json().catch(() => null)) as {
    ok?: boolean;
    result?: { url?: string };
  } | null;
  return body?.result?.url?.trim() ?? '';
}

/**
 * Menjalankan long-polling getUpdates Telegram secara otomatis di lingkungan lokal
 * ketika bot dikonfigurasi dan belum memakai webhook HTTPS publik.
 */
export function startTelegramPolling(): () => void {
  if (!shouldEnablePolling()) {
    return () => {};
  }

  const { botToken } = getTelegramConfig();
  const controller = new AbortController();
  let stopped = false;

  const runLoop = async () => {
    try {
      const existingWebhookUrl = await fetchWebhookUrl(botToken, controller.signal);
      if (existingWebhookUrl) {
        logger.info('Telegram webhook aktif; long-polling lokal dilewati.');
        return;
      }
    } catch {
      /* Lanjutkan mencoba polling ketika getWebhookInfo gagal sementara */
    }

    logger.info('Telegram long-polling aktif untuk tombol konfirmasi & perintah bot.');
    let offset = 0;

    while (!stopped && !controller.signal.aborted) {
      try {
        const res = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/getUpdates`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            offset,
            timeout: 20,
            allowed_updates: ['message', 'callback_query'],
          }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
        });

        if (res.status === 409) {
          logger.warn('Telegram getUpdates 409 Conflict; menunggu 10 detik sebelum mencoba ulang.');
          await sleep(10_000, controller.signal);
          continue;
        }
        if (!res.ok) {
          await sleep(5_000, controller.signal);
          continue;
        }

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          result?: TelegramUpdateEnvelope[];
        } | null;
        const updates = Array.isArray(data?.result) ? data.result : [];

        for (const update of updates) {
          offset = Math.max(offset, update.update_id + 1);
          try {
            const handled = await processTelegramUpdate(update);
            logger.info({ updateId: update.update_id, handled }, 'Update Telegram diproses');
          } catch (err) {
            logger.warn(
              {
                updateId: update.update_id,
                err: err instanceof Error ? err.message : String(err),
              },
              'Gagal memproses update Telegram',
            );
          }
        }
      } catch (err) {
        if (stopped || controller.signal.aborted) break;
        const name = err instanceof Error ? err.name : '';
        if (name === 'AbortError') break;
        await sleep(5_000, controller.signal);
      }
    }
  };

  void runLoop();

  return () => {
    stopped = true;
    controller.abort();
  };
}
