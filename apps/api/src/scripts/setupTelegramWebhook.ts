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
  return (await res.json()) as {
    ok: boolean;
    result?: { pending_update_count?: number; url?: string; last_error_date?: number };
  };
}

async function main() {
  const [, , cmd = 'info', targetUrl] = process.argv;
  const { webhookSecret } = getTelegramConfig();

  if (cmd === 'info') {
    const info = await callBot('getWebhookInfo');
    console.log({
      ok: info.ok,
      pending: info.result?.pending_update_count,
      active: Boolean(info.result?.url),
      lastErrorAt: info.result?.last_error_date,
    });
    return;
  }

  if (cmd === 'set') {
    if (
      !targetUrl ||
      !targetUrl.startsWith('https://') ||
      new URL(targetUrl).pathname !== '/api/telegram/webhook'
    ) {
      throw new Error(
        'Sertakan URL HTTPS publik, contoh: pnpm --filter api telegram:webhook set https://domain-anda/api/telegram/webhook',
      );
    }
    if (!/^[a-zA-Z0-9_-]{1,256}$/.test(webhookSecret)) {
      throw new Error('TELEGRAM_WEBHOOK_SECRET wajib diisi sebelum mendaftarkan webhook');
    }
    const result = await callBot('setWebhook', {
      url: targetUrl,
      secret_token: webhookSecret,
      allowed_updates: ['message', 'callback_query'],
    });
    if (!result.ok) throw new Error('Pendaftaran webhook Telegram gagal.');
    const menu = await callBot('setMyCommands', {
      commands: [
        { command: 'menu', description: 'Menu admin TIEN SALON' },
        { command: 'reservasi', description: 'Jadwal hari ini, tanggal atau kode reservasi' },
        { command: 'pending', description: 'Periksa antrean pembayaran' },
        { command: 'bayar', description: 'Status pembayaran berdasarkan kode' },
        { command: 'approve', description: 'Setujui pembayaran berdasarkan kode' },
        { command: 'tolak', description: 'Tolak pembayaran berdasarkan kode dan alasan' },
        { command: 'summary', description: 'Ringkasan pembayaran' },
        { command: 'layanan', description: 'Layanan aktif dan tarif' },
        { command: 'rag', description: 'Periksa RAG dan katalog' },
      ],
    });
    if (!menu.ok) throw new Error('Pembaruan menu Telegram gagal.');
    console.log('Webhook dan menu Telegram aktif.');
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
