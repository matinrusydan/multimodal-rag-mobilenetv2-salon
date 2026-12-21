import { z } from 'zod';
import { env } from '../config/env';
import { db } from '../config/db';
import { serviceRepository } from '../repositories/ServiceRepository';
import { reservationRepository } from '../repositories/ReservationRepository';
import { paymentRepository } from '../repositories/PaymentRepository';
import { escapeTelegramHtml as html } from './TelegramService';

const readySchema = z.object({
  status: z.string(),
  checks: z.array(
    z.object({
      name: z.string(),
      ok: z.boolean(),
      active_services: z.number().optional(),
      evidence_count: z.number().optional(),
    }),
  ),
});
const rupiah = (n: number) => 'Rp' + Number(n).toLocaleString('id-ID');
const statusNames: Record<string, string> = {
  pending: 'Menunggu',
  confirmed: 'Dikonfirmasi',
  completed: 'Selesai',
  cancelled: 'Batal',
  paid: 'Lunas',
  failed: 'Ditolak',
  awaiting_verification: 'Perlu verifikasi',
};
const status = (s: string) => html(statusNames[s] ?? s);
export async function checkRag(): Promise<string> {
  try {
    const res = await fetch(env.AI_URL.replace(/\/+$/, '') + '/ai/ready', {
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    });
    const report = readySchema.parse(await res.json());
    const catalog = report.checks.find((c) => c.name === 'catalog_api');
    const corpus = report.checks.find((c) => c.name === 'runtime_corpus');
    const generation = report.checks.find((c) => c.name === 'generation_configuration');
    return [
      '<b>Konfigurasi RAG</b> · ' +
        (res.ok && report.status === 'configuration_ready' ? 'Siap' : 'Perlu diperiksa'),
      'Korpus · ' +
        (corpus?.ok ? String(corpus.evidence_count ?? 0) + ' referensi' : 'Tidak tersedia'),
      'Katalog · ' +
        (catalog?.ok ? String(catalog.active_services ?? 0) + ' layanan' : 'Tidak tersedia'),
      'Konfigurasi model · ' + (generation?.ok ? 'Siap' : 'Periksa pengaturan'),
      'Pemeriksaan ini tidak menjalankan model.',
    ].join('\n');
  } catch {
    return 'Status RAG belum bisa dibaca. Coba lagi atau periksa layanan AI.';
  }
}
export async function salonCheck(cmd: string, arg = ''): Promise<string> {
  if (cmd === '/rag') return checkRag();
  if (cmd === '/layanan') {
    const rows = await serviceRepository.listActive();
    return [
      '<b>Layanan aktif (' + rows.length + ')</b>',
      ...rows
        .slice(0, 20)
        .map((s) => html(s.name) + ' · ' + rupiah(s.price) + ' · ' + s.duration_min + ' menit'),
    ].join('\n');
  }
  if (cmd === '/bayar') {
    const p = await paymentRepository.findByCode(arg.toUpperCase());
    return p
      ? [html(p.code), status(p.status), rupiah(p.amount)].join(' · ')
      : 'Pembayaran tidak ditemukan. Gunakan /bayar PAY-XXXXXX.';
  }
  if (arg && !/^\d{4}-\d{2}-\d{2}$/.test(arg)) {
    const r = await reservationRepository.findByCode(arg.toUpperCase());
    if (!r) return 'Reservasi tidak ditemukan. Gunakan /reservasi KODE atau /reservasi YYYY-MM-DD.';
    const [detail, p] = await Promise.all([
      reservationRepository.findById(r.id),
      paymentRepository.findByReservationId(r.id),
    ]);
    const date = await db('reservations')
      .where({ id: r.id })
      .select(db.raw('date::text as day'))
      .first();
    return [
      '<b>' + html(r.code) + '</b> · ' + status(r.status),
      html(date?.day) + ' · ' + html(r.time.slice(0, 5)) + ' WIB',
      html(
        detail?.items
          .map((s) => s.service_name)
          .join(', ')
          .slice(0, 900),
      ),
      rupiah(r.total),
      p ? html(p.code) + ' · ' + status(p.status) : 'Tanpa pembayaran',
    ].join('\n');
  }
  const day =
    arg || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const d = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== day)
    return 'Tanggal tidak valid. Contoh /reservasi 2026-12-21.';
  const rows = await db('reservations')
    .where({ date: day })
    .select('code', 'time', 'status', 'total')
    .orderBy('time')
    .limit(21);
  return [
    '<b>Reservasi · ' + html(day) + ' WIB</b>',
    ...rows
      .slice(0, 20)
      .map(
        (r) =>
          html(r.time.slice(0, 5)) +
          ' · <code>' +
          html(r.code) +
          '</code> · ' +
          status(r.status) +
          ' · ' +
          rupiah(r.total),
      ),
    ...(rows.length > 20
      ? ['20 pertama. Lihat selengkapnya di dashboard.']
      : !rows.length
        ? ['Belum ada reservasi.']
        : []),
  ].join('\n');
}
