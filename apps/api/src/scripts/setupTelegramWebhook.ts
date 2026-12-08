import { getTelegramConfig } from '../services/TelegramService';

const TELEGRAM_API_BASE = 'https://api.telegram.org';

async function callBot(method: string, body?: Record<string, unknown>) {
  const { botToken } = getTelegramConfig();
  if (!botToken) {
    throw new Error('TELEGRAM_BOT_TOKEN belum dikonfigurasi pada environment');
  }
  const res = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
    method: body ? 'POST' : 'GET',
    ...(body
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  return res.json();
}

async function main() {
  const [, , cmd = 'info', targetUrl] = process.argv;
  const { webhookSecret } = getTelegramConfig();

  if (cmd === 'info') {
    const info = await callBot('getWebhookInfo');
    console.log(JSON.stringify(info, null, 2));
    return;
  }

  if (cmd === 'set') {
    if (!targetUrl || !targetUrl.startsWith('https://')) {
      throw new Error(
        'Sertakan URL HTTPS publik, contoh: pnpm --filter api telegram:webhook set https://domain-anda/api/telegram/webhook',
      );
    }
    if (!webhookSecret) {
      throw new Error('TELEGRAM_WEBHOOK_SECRET wajib diisi sebelum mendaftarkan webhook');
    }
    const result = await callBot('setWebhook', {
      url: targetUrl,
      secret_token: webhookSecret,
      allowed_updates: ['message', 'callback_query'],
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (cmd === 'delete') {
    const result = await callBot('deleteWebhook', { drop_pending_updates: false });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.error(
    'Penggunaan: tsx src/scripts/setupTelegramWebhook.ts <info|set <https-url>|delete>',
  );
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
